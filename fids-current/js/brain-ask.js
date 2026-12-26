// js/brain-ask.js - THE ASK OF A SCREEN TO THE BRAIN OF ITS AIRPORT (v24290)
//
// Every airport the boards serve has a brain on the proxy (a Durable Object,
// workers/airport-brain.js) that keeps a version for each part of what a
// screen shows: config (the airport settings), dock (the dry dock), screens
// (the screen lines of the airport) and flights (the shared copies of its
// lists). A screen asks GET /brain/<IATA> every 15 seconds and runs its own
// existing code for a part only when the version of that part moved.
//
// When an ask fails (no network, an error, a timeout, an airport with no
// brain) the asker says it is not healthy, and the screen goes back to the
// polls it has always run, exactly as they were, until an ask answers
// again. A failed ask is tried again later each time (15, 30, 60, then
// every 120 seconds); an airport with no brain (404) is asked again only
// after ten minutes.
//
// After a change, a part can be read once more a little later (followUp):
// the stores behind the proxy take up to a minute to show a write in every
// location, so the first read may still find the old copy.
//
// A part the brain does not watch at an airport is answered as null (the
// flights of an airport whose lists pass no shared copy). When every part an
// asker follows is null, nothing it follows can move: it asks again only
// after five minutes (quietMs), and the first answer with a number for one
// of them brings back the 15 seconds. In between the asker is not healthy
// (the last answer grows old): a page that leans on health to skip its own
// polls follows a part the brain always watches (the board follows them all).
//
// v24292 - every answer also says the time of the proxy, and quick answers
// set the clock of the page to it (serverNow, THE CLOCK OF THE PROXY below):
// the status stamps of the rows are read at that clock (js/flight-status.js).
//
// No words: nothing here is shown to anybody. Loaded by fids.html,
// gids.html, bids.html, traffic.html (for js/fids-core.js), studio/player.html
// and app.html; tested in node (tests/brain-ask.test.js).
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.ocBrain = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var PARTS = ['config', 'dock', 'screens', 'flights'];
  var DEFAULTS = {
    everyMs: 15000,      // one ask every 15 seconds
    firstMs: 3000,       // the first, a few seconds after the page starts
    timeoutMs: 8000,     // an ask with no answer by then has failed
    healthyMs: 45000,    // the last good answer is trusted this long
    followUpMs: 65000,   // a part changed: read once more this much later
    maxBackoffMs: 120000,
    missingMs: 600000,   // an airport with no brain: asked again after this
    quietMs: 300000      // every part followed is unwatched (null): asked again after this
  };
  var IATA_RE = /^[A-Z]{3}$/;

  function num(v, d) { return typeof v === 'number' && isFinite(v) && v >= 0 ? v : d; }

  function validAnswer(j, ap) {
    if (!j || typeof j !== 'object' || j.ap !== ap || !j.v || typeof j.v !== 'object') return false;
    for (var i = 0; i < PARTS.length; i++) {
      var x = j.v[PARTS[i]];
      if (x !== null && (typeof x !== 'number' || !isFinite(x))) return false;
    }
    return true;
  }

  // -- THE CLOCK OF THE PROXY (v24292) ---------------------------------------
  // Each answer carries the time of the proxy when it answered (t). An ask
  // notes the time of this device before it asks (t0) and when the answer is
  // read (t1): t minus the middle of the two is how far this clock is behind
  // the proxy (its skew). One clock for the page, shared by every asker.
  // Only quick answers count (under SKEW_FAST_MS, so the middle is near the
  // moment t was written); the last SKEW_KEEP are kept, and the largest wins
  // (a slow answer only makes the skew look smaller). A skew past
  // SKEW_MAX_MS is not a clock set wrong but a broken answer, and is dropped.
  // serverNow is the time of this device moved by that skew, or the time of
  // this device alone before the first quick answer. js/flight-status.js
  // reads the status stamp of a row at it (FidsStatus.now), so every screen
  // of an airport turns a status at the same time of the proxy, whatever the
  // clock of the device says.
  var SKEW_FAST_MS = 3000;
  var SKEW_KEEP = 5;
  var SKEW_MAX_MS = 36 * 3600000;
  var SKEW_STEP_MS = 2000;
  var skews = [];
  // A clock of the device set again (a TV that starts hours behind and is
  // then put right by the network, a clock put back on automatic) moves the
  // time of the device by the whole step at once, and every skew kept from
  // before is wrong by that much: kept as the largest, it would move
  // serverNow by the step until five new answers pushed it out, and for good
  // while the brain is down. So each look (an answer read, a call of
  // serverNow) notes the time of the device beside a steady clock that no
  // setting moves (performance.now), and when the time of the device moved
  // more than SKEW_STEP_MS apart from the steady clock since the last look,
  // the kept skews are dropped: serverNow is then the time of the device
  // alone until the next quick answer (about 15 s later). A page with no
  // steady clock keeps its skews as before.
  var seen = null;   // the two clocks at the last look: { wall, mono }
  function steadyNow() {
    try {
      return typeof performance === 'object' && performance && typeof performance.now === 'function' ? performance.now() : NaN;
    } catch (e) { return NaN; }
  }
  function look() {
    var wall = Date.now(), mono = steadyNow();
    if (typeof wall !== 'number' || !isFinite(wall) || typeof mono !== 'number' || !isFinite(mono)) { seen = null; return; }
    if (seen && Math.abs((wall - seen.wall) - (mono - seen.mono)) > SKEW_STEP_MS) skews = [];
    seen = { wall: wall, mono: mono };
  }
  function noteServerTime(t0, t1, t) {
    look();
    if (typeof t !== 'number' || !isFinite(t) || typeof t0 !== 'number' || typeof t1 !== 'number') return;
    var took = t1 - t0;
    if (!(took >= 0 && took < SKEW_FAST_MS)) return;
    var skew = t - (t0 + t1) / 2;
    if (!isFinite(skew) || Math.abs(skew) > SKEW_MAX_MS) return;
    skews.push(skew);
    while (skews.length > SKEW_KEEP) skews.shift();
  }
  function serverNow() {
    look();
    var n = Date.now();
    return skews.length ? n + Math.max.apply(null, skews) : n;
  }

  function createBrainAsker(opts) {
    opts = opts || {};
    var base = String(opts.base || '').replace(/\/+$/, '');
    var airportOf = typeof opts.airport === 'function' ? opts.airport : function () { return opts.airport || ''; };
    var onChange = opts.onChange || {};
    var onHealth = typeof opts.onHealth === 'function' ? opts.onHealth : null;
    var paused = typeof opts.paused === 'function' ? opts.paused : function () { return false; };
    var fetchFn = opts.fetch || (typeof fetch === 'function' ? function (u, o) { return fetch(u, o); } : null);
    var setT = opts.setTimeout || function (f, ms) { return setTimeout(f, ms); };
    var clearT = opts.clearTimeout || function (t) { clearTimeout(t); };
    var now = opts.now || function () { return Date.now(); };
    var everyMs = num(opts.everyMs, DEFAULTS.everyMs);
    var firstMs = num(opts.firstMs, DEFAULTS.firstMs);
    var timeoutMs = num(opts.timeoutMs, DEFAULTS.timeoutMs);
    var healthyMs = num(opts.healthyMs, DEFAULTS.healthyMs);
    var followUpMs = num(opts.followUpMs, DEFAULTS.followUpMs);
    var maxBackoffMs = num(opts.maxBackoffMs, DEFAULTS.maxBackoffMs);
    var missingMs = num(opts.missingMs, DEFAULTS.missingMs);
    var quietMs = num(opts.quietMs, DEFAULTS.quietMs);
    var parts = Array.isArray(opts.parts) ? opts.parts.filter(function (p) { return PARTS.indexOf(p) !== -1; }) : PARTS.slice();
    var gaps = opts.gapMs || {};          // a part: the least time between two runs
    var followUp = opts.followUp || {};   // a part: true to read once more after a change
    var catchUp = Array.isArray(opts.catchUp) ? opts.catchUp : [];   // parts run when the asks start to answer

    var st = { ap: '', known: null, ok: false, okAt: 0, okAp: '', fails: 0, said: false, ever: false, missing: {}, asks: 0, quietUntil: 0 };
    var timer = null;
    var running = false;
    var slots = {};     // a part: its one waiting run, { t, kind }
    var lastRun = {};

    function healthy() {
      return !!(running && st.ok && st.okAp && st.okAp === st.ap && now() - st.okAt <= healthyMs);
    }

    // in the long wait of an asker whose parts are all unwatched; a wait
    // longer than quietMs is a clock set back, and is over
    function quiet() {
      var left = st.quietUntil - now();
      return !!st.quietUntil && left > 0 && left <= quietMs;
    }

    function schedule(ms) {
      if (!running) return;
      if (timer) clearT(timer);
      timer = setT(tick, ms);
    }

    function call(part, why, first) {
      var fn = onChange[part];
      lastRun[part] = now();
      if (typeof fn !== 'function') return;
      try { fn({ part: part, why: why, first: !!first }); } catch (e) {}
    }

    function clearSlot(part) {
      var s = slots[part];
      if (s) { clearT(s.t); slots[part] = null; }
    }

    function arm(part, ms, kind, why, first) {
      clearSlot(part);
      slots[part] = { kind: kind, t: setT(function () {
        slots[part] = null;
        if (!running) return;
        if (kind === 'defer') fire(part, why, first);
        else call(part, 'follow', false);
      }, ms) };
    }

    // Run a part now, or at the end of its gap; then once more later when
    // the part is read again after a change (followUp).
    function fire(part, why, first) {
      var gap = num(gaps[part], 0), t = now();
      if (gap && lastRun[part] && t - lastRun[part] < gap) { arm(part, lastRun[part] + gap - t, 'defer', why, first); return; }
      call(part, why, first);
      if (followUp[part]) arm(part, followUpMs, 'follow');
      else clearSlot(part);
    }

    function say(h, first) {
      st.said = h;
      if (!onHealth) return;
      try { onHealth(h, { first: !!first }); } catch (e) {}
    }

    function askOnce(ap) {
      return new Promise(function (resolve) {
        var settled = false;
        var ctl = null;
        try { ctl = typeof AbortController === 'function' ? new AbortController() : null; } catch (e) { ctl = null; }
        function end(out) {
          if (settled) return;
          settled = true;
          clearT(late);
          resolve(out);
        }
        var late = setT(function () {
          try { if (ctl) ctl.abort(); } catch (e) {}
          end({ fail: 'timeout' });
        }, timeoutMs);
        var p;
        var t0 = Date.now();   // the clock of this device, for the skew (noteServerTime)
        try {
          if (!fetchFn) throw new Error('no fetch');
          var o = { cache: 'no-store' };
          if (ctl) o.signal = ctl.signal;
          p = fetchFn(base + '/brain/' + ap, o);
        } catch (e) { p = Promise.reject(e); }
        Promise.resolve(p).then(function (r) {
          if (!r || !r.ok) return { fail: r && r.status === 404 ? 'missing' : 'error' };
          return r.json().then(function (j) {
            if (!validAnswer(j, ap)) return { fail: 'error' };
            try { noteServerTime(t0, Date.now(), j.t); } catch (e) {}
            return { v: j.v };
          });
        }).then(end, function () { end({ fail: 'error' }); });
      });
    }

    function done(ap, res) {
      if (!running) return;
      if (ap !== st.ap) { schedule(0); return; }   // the airport changed during the ask
      if (res && res.v) {
        var was = healthy() && st.said;
        var prev = st.known;
        var first = !st.ever;
        st.known = {};
        for (var i = 0; i < PARTS.length; i++) st.known[PARTS[i]] = res.v[PARTS[i]];
        st.ok = true; st.okAt = now(); st.okAp = ap; st.fails = 0; st.ever = true;
        if (!was || !prev) {
          // the asks answer (again): catch up once, then follow the versions
          say(true, first);
          for (var c = 0; c < catchUp.length; c++) if (parts.indexOf(catchUp[c]) !== -1) fire(catchUp[c], 'gain', first);
        } else {
          for (var k = 0; k < parts.length; k++) {
            var p = parts[k];
            if (prev[p] !== st.known[p]) fire(p, 'change', false);
          }
        }
        // nothing followed is watched here: the next ask after a long wait
        var none = parts.length > 0;
        for (var q = 0; q < parts.length; q++) if (st.known[parts[q]] !== null) none = false;
        st.quietUntil = none ? now() + quietMs : 0;
        schedule(everyMs);
        return;
      }
      st.ok = false;
      st.fails += 1;
      if (st.said) say(false, false);
      if (res && res.fail === 'missing') { st.missing[ap] = now() + missingMs; schedule(everyMs); return; }
      schedule(Math.min(maxBackoffMs, everyMs * Math.pow(2, Math.min(st.fails - 1, 6))));
    }

    function tick() {
      timer = null;
      if (!running) return;
      var ap = '';
      try { ap = String(airportOf() || '').toUpperCase(); } catch (e) { ap = ''; }
      var hold = false;
      try { hold = !!paused(); } catch (e) { hold = false; }
      if (!IATA_RE.test(ap) || hold) { schedule(everyMs); return; }
      if (ap !== st.ap) { st.ap = ap; st.known = null; st.ok = false; st.fails = 0; st.quietUntil = 0; }
      if (quiet()) { schedule(everyMs); return; }
      if (st.missing[ap] && now() < st.missing[ap]) {
        if (st.said) say(false, false);
        schedule(everyMs);
        return;
      }
      st.asks += 1;
      askOnce(ap).then(function (res) { done(ap, res); }, function () { done(ap, { fail: 'error' }); });
    }

    return {
      start: function () { if (running) return this; running = true; schedule(firstMs); return this; },
      stop: function () {
        running = false;
        if (timer) { clearT(timer); timer = null; }
        for (var p in slots) if (Object.prototype.hasOwnProperty.call(slots, p)) clearSlot(p);
        return this;
      },
      healthy: healthy,
      askNow: function () { st.quietUntil = 0; schedule(0); },
      state: function () {
        return { ap: st.ap, known: st.known, ok: st.ok, okAt: st.okAt, fails: st.fails, asks: st.asks, healthy: healthy(), quiet: quiet() };
      }
    };
  }

  return { createBrainAsker: createBrainAsker, PARTS: PARTS.slice(), DEFAULTS: DEFAULTS, serverNow: serverNow };
});
