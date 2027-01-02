// ═══════════════════════════════════════════════════════════════════════
// FEED ROUTER — the boards' flight-data layer, EXTRACTED from fids-core.js
// (v23230,
// t fix you you built over it'). One source for every surface: the
// per-airport authority feeds (YQM/cyqm with real gates, MCO/GOAA, YUL/ADM,
// TPA, YYZ, YHU, YTZ, PANYNJ, MIA) with the AeroDataBox windows as the
// fallback — the boards and the mobile app now run THIS SAME file instead
// of the app keeping a private copy of half of it.
//
// Load order: this file loads BEFORE fids-core.js on board pages. The board
// then supplies the richer runtime deps (adbPacedFetch's rate-paced queue,
// _yqmCacheAircraftMerge, _cityFromStopLabel); the shims below only stand in
// on surfaces that load the router alone (the mobile app), and the board's
// own definitions override them the moment fids-core.js loads.
// ═══════════════════════════════════════════════════════════════════════
// Shim: plain fetch when the board's paced ADB queue isn't loaded. Every
// in-router call already targets the proxy URL, so no rewriting is needed.
window.adbPacedFetch = window.adbPacedFetch || function (url, opts) { return fetch(url, opts); };

// ── FEED STATUS AND LAST-GOOD, FOR EVERY AIRPORT (v23996) ──────────────────
// What the last fetch for an airport and direction actually produced: rows
// from the live feed, the airport's last good list (stale, with the time it
// is from), or nothing. The board reads fidsFeedStatus() to say so in its own
// languages instead of drawing "NO FLIGHTS IN WINDOW" under a LIVE stamp.
//
// The worker now answers a failed feed with 503 {error:"blocked"|"error"}, or
// with its own last good copy (up to 3 h) marked X-Feed-State: stale. This
// side keeps one more copy, per screen, for 180 minutes — the rule Moncton and
// Orlando already follow (their own chains below are untouched) — so a screen
// that loses the worker as well still shows the last list it had, marked.
//
// Storage is shared by every board this browser runs (the stream's rotator
// runs dozens) and by everything else on this origin — the dock list, Moncton's
// and Orlando's own last-good copies — inside a quota of about five million
// characters. So these copies are held to a budget: FEED_LG_MAX_KEYS most
// recent, none larger than FEED_LG_MAX_BYTES, all of them together within
// FEED_LG_TOTAL_BYTES (the oldest go first), and a full localStorage gives up
// quietly rather than pushing out anything else. They are rewritten at most
// every FEED_LG_WRITE_EVERY_MS: the copy in memory is always current, and the
// stored one is only for a screen that reboots into an outage.
var FEED_LG_MAX_MS = 180 * 60000;
var FEED_LG_PREFIX = 'fids_feed_lastgood_';
var FEED_LG_INDEX = 'fids_feed_lastgood_index';
var FEED_LG_MAX_KEYS = 6;
var FEED_LG_MAX_BYTES = 900000;
var FEED_LG_TOTAL_BYTES = 1200000;
var FEED_LG_WRITE_EVERY_MS = 3 * 60000;
// A list this young is not "old data". The worker itself serves its shared
// copy as live for three to five minutes, and Moncton's firewall refuses about
// a third of requests at random, so a board that showed the strip the moment
// one answer failed would put it up and take it down all day. Under this age
// the board shows the list as it does a live one; past it, it says how old.
var FEED_STALE_QUIET_MS = 5 * 60000;
// A LIST THE AIRPORT STOPPED WRITING (2026-11-18, New Orleans: its feed
// answered all morning with a table last written at 00:15). The worker now
// reads that feed's own stamp and says how old the airport's data is: on its
// stale answer, and on its 503 once the data is past three hours. This screen
// took every one of those fetches for a live list and dated its own copy by
// its own clock, so the copy claims to be minutes old when the rows in it are
// hours old. The airport's stamp wins: a copy is never dated later than the
// airport last wrote its list, and is not shown at all once that is past the
// 180 minutes. With nothing left to show, the panel adds the store's "Last
// update {TIME}" under "Live data unavailable" while that time is recent
// enough for a clock time alone to be read correctly.
// ONLY THE AIRPORT'S STAMP DOES THAT (_feed.dataAt), never the plain time of
// a stale answer (_feed.asOf). That one is the age of the copy one worker
// isolate holds, and while an airport refuses the worker two isolates hold
// copies of different ages for a few minutes: a screen that took the older
// answer's time for the truth would swap its own newer list for the older
// one and rewrite its stored copy on every other poll (a Toronto list is
// about half a million characters).
var FEED_DOWN_TIME_MAX_MS = 12 * 3600000;
// Their own last-good chains already exist (YQM: fids_yqm_lastgood_*, MCO:
// fids_mco_lastgood_*); they report into the status, and are not copied twice.
var FEED_OWN_LASTGOOD = { YQM: 1, MCO: 1 };
try { window.__fidsFeedStatus = window.__fidsFeedStatus || {}; window._feedLgMem = window._feedLgMem || {}; } catch (e) {}
var _feedCallNote = {};
function _feedDirOf(direction) { return direction === 'Departure' ? 'dep' : 'arr'; }
function _feedListKey(direction) { return direction === 'Departure' ? 'departures' : 'arrivals'; }
// Record what the worker said about this answer: the body's _feed, or the
// X-Feed-* headers (Moncton's body is a bare array), or a 503's error.
function _feedNote(iata, dir, r, body) {
  try {
    var st = null, asOf = null;
    var meta = body && !Array.isArray(body) && body._feed;
    if (meta && meta.state) { st = meta.state; asOf = meta.asOf ? Date.parse(meta.asOf) : null; }
    else if (r && r.headers && typeof r.headers.get === 'function') {
      st = r.headers.get('X-Feed-State');
      var a = r.headers.get('X-Feed-As-Of');
      asOf = a ? Date.parse(a) : null;
    }
    if (!st && r && r.status === 503 && body && (body.error === 'blocked' || body.error === 'error')) st = body.error;
    // dataAt: the airport's own stamp on a list it stopped writing, when the
    // worker read one. Only ever in the body.
    var dataAt = (meta && meta.state && meta.dataAt) ? Date.parse(meta.dataAt) : null;
    if (st) _feedCallNote[iata + '|' + dir] = { state: st, asOf: isNaN(asOf) ? null : asOf, dataAt: (dataAt && !isNaN(dataAt)) ? dataAt : null };
  } catch (e) {}
}
// A worker answer that says the feed itself failed (not a network blip).
function _feedIsDown(r, body) {
  return !!(r && r.status === 503 && body && (body.error === 'blocked' || body.error === 'error'));
}
function _feedDownError(iata, body) {
  var e = new Error(iata + ' feed ' + ((body && body.error) || 'unavailable'));
  e.feedDown = (body && body.error) || 'error';
  return e;
}
function _feedLgKey(iata, dir) { return FEED_LG_PREFIX + iata + '_' + dir; }
var _feedLgBigAt = {};
// The index: { key: [savedAt, length] } for every copy of ours in storage.
function _feedLgIndex() {
  var idx = {};
  try { idx = JSON.parse(localStorage.getItem(FEED_LG_INDEX) || '{}') || {}; } catch (e) { idx = {}; }
  Object.keys(idx).forEach(function (k) {
    var v = idx[k];
    if (!Array.isArray(v) || typeof v[0] !== 'number') delete idx[k];
  });
  return idx;
}
function _feedLgSave(iata, dir, out, asOf, redate) {
  var k = _feedLgKey(iata, dir);
  try { window._feedLgMem[k] = { asOf: asOf, out: out }; } catch (e) {}
  // v23998 — Moncton and Orlando store their own copies (their chains below),
  // so only the others are written to storage here. The copy in memory is kept
  // for them too — the same object the board already holds, so it costs
  // nothing: a Moncton list from its second source (the webhook cache, after
  // cyqm.ca refused) has no copy in Moncton's own chain, and without this one
  // a failure on the next poll emptied a board that had been showing it.
  if (FEED_OWN_LASTGOOD[iata]) return;
  try {
    var now = Date.now();
    var idx = _feedLgIndex();
    // Stored recently enough (or found too big recently): the memory copy
    // carries the rest, and the list is not serialised on every poll. Except
    // a copy being dated EARLIER (redate): the stored one claims a later time
    // than the list is from and would win over the memory copy on the next
    // load, so it is rewritten now. That happens once per stamp: the copy
    // then carries the stamp, and is no longer later than it.
    if (!redate && idx[k] && now - idx[k][0] < FEED_LG_WRITE_EVERY_MS) return;
    if (!redate && _feedLgBigAt[k] && now - _feedLgBigAt[k] < FEED_LG_WRITE_EVERY_MS) return;
    var txt = JSON.stringify({ ts: now, asOf: asOf, out: out });
    var drop = function (old) { try { localStorage.removeItem(old); } catch (e2) {} delete idx[old]; };
    if (txt.length > FEED_LG_MAX_BYTES) {
      // Too big to keep here (a very large airport): not stored, and an older
      // stored copy of it is not left to be shown in its place.
      _feedLgBigAt[k] = now;
      if (idx[k]) { drop(k); try { localStorage.setItem(FEED_LG_INDEX, JSON.stringify(idx)); } catch (e4) {} }
      return;
    }
    delete idx[k];
    // Newest first; keep what fits in the key count and the budget beside this one.
    var keys = Object.keys(idx).sort(function (a, b) { return idx[b][0] - idx[a][0]; });
    var used = txt.length;
    keys.forEach(function (old, i) {
      if (i >= FEED_LG_MAX_KEYS - 1 || used + (idx[old][1] || 0) > FEED_LG_TOTAL_BYTES) drop(old);
      else used += idx[old][1] || 0;
    });
    try {
      localStorage.setItem(k, txt);
      idx[k] = [now, txt.length];
    } catch (eQ) {
      // Full: drop every copy of ours and try once more; if that fails too,
      // keep the copy in memory only.
      Object.keys(idx).forEach(drop);
      try { localStorage.removeItem(k); } catch (e5) {}
      try { localStorage.setItem(k, txt); idx[k] = [now, txt.length]; } catch (eQ2) {}
    }
    localStorage.setItem(FEED_LG_INDEX, JSON.stringify(idx));
  } catch (e) {}
}
function _feedLgLoad(iata, dir, now) {
  var k = _feedLgKey(iata, dir);
  var best = null;
  try {
    var m = window._feedLgMem[k];
    if (m && m.out && m.asOf && now - m.asOf < FEED_LG_MAX_MS) best = m;
  } catch (e) {}
  try {
    var ls = JSON.parse(localStorage.getItem(k) || 'null');
    var at = ls && (ls.asOf || ls.ts);
    if (ls && ls.out && at && now - at < FEED_LG_MAX_MS && (!best || at > best.asOf)) best = { asOf: at, out: ls.out };
  } catch (e) {}
  return best;
}
function _feedSetStatus(iata, dir, state, asOf, why) {
  // The airport code arrives from the page's URL (?ap=): only an IATA or ICAO
  // code, and never an object's own machinery, becomes a key here (CodeQL
  // js/prototype-polluting-assignment).
  iata = String(iata || '').toUpperCase();
  if (!/^[A-Z0-9]{3,4}$/.test(iata) || (dir !== 'dep' && dir !== 'arr')) return;
  try {
    var s = window.__fidsFeedStatus;
    s[iata] = s[iata] || {};
    var prev = s[iata][dir];
    s[iata][dir] = { state: state, asOf: asOf || null, why: why || null, at: Date.now() };
    if (!prev || prev.state !== state || prev.asOf !== (asOf || null)) {
      try { window.dispatchEvent(new CustomEvent('fids-feed-status', { detail: { iata: iata, dir: dir, state: state, asOf: asOf || null } })); } catch (e2) {}
    }
  } catch (e) {}
}
/**
 * The board's view of one airport's feed.
 *   fidsFeedStatus('YYZ', 'dep') → { state: 'live'|'stale'|'unavailable', asOf }
 *     ('stale' only once the list shown is FEED_STALE_QUIET_MS old)
 *   fidsFeedStatus('YYZ')        → both directions: 'live' when both are live,
 *     'unavailable' when neither has anything, otherwise 'stale' with the
 *     OLDEST time any shown list is from (asOf null when one side has nothing).
 */
// A stale list younger than FEED_STALE_QUIET_MS reads as live (quiet: true).
function _feedQuiet(x, now) {
  if (x && x.state === 'stale' && x.asOf && now - x.asOf < FEED_STALE_QUIET_MS) {
    return { state: 'live', asOf: x.asOf, quiet: true };
  }
  return x;
}
function fidsFeedStatus(iata, dir) {
  try {
    var s = (window.__fidsFeedStatus || {})[String(iata || '').toUpperCase()] || {};
    var now = Date.now();
    if (dir) return _feedQuiet(s[dir], now) || { state: 'live', asOf: null };
    var d = _feedQuiet(s.dep, now) || { state: 'live' }, a = _feedQuiet(s.arr, now) || { state: 'live' };
    if (d.state === 'live' && a.state === 'live') return { state: 'live', asOf: null };
    if (d.state === 'unavailable' && a.state === 'unavailable') return { state: 'unavailable', asOf: null };
    var times = [d, a].filter(function (x) { return x.state === 'stale' && x.asOf; }).map(function (x) { return x.asOf; });
    return { state: 'stale', asOf: times.length ? Math.min.apply(null, times) : null,
      partial: d.state === 'unavailable' || a.state === 'unavailable' };
  } catch (e) { return { state: 'live', asOf: null }; }
}
try { window.fidsFeedStatus = fidsFeedStatus; } catch (e) {}
// ── 2026-11-18 — WHEN AN AIRPORT WILL NOT SHARE ITS FLIGHT LIST, THE BOARD
// SAYS WHO (docs/AIRPORT-FEED-NOTICE.md) ─────────────────────────────────────
// A feed that is down reads "Live data unavailable" on every surface, which
// is true and says nothing of why. For an airport that has been asked for
// its flight information and will not give it, the boards say so instead,
// by name. One table, one of two states per airport:
//   'refused'  the airport has answered IN WRITING that it will not share
//              its flight information. Never set on silence, on a guess, or
//              on what a website does.
//   'blocked'  the airport has not answered, and its website does not let
//              the board read the flight list.
// THE TABLE IS EMPTY, and stays empty until an airport has answered or has
// been given its time to: with nothing in it, no board anywhere changes by
// one word. An airport is added here by a change of its own, with the date
// and the kind of answer in the comment beside it, never a person's name.
// The sentence only ever stands where "Live data unavailable" would have
// stood: while the feed is down. A feed that answers is shown as it always
// was, whatever this table says.
var AIRPORT_FEED_NOTICE = {};
var FEED_NOTICE_STR = { refused: 'feedRefused', blocked: 'feedBlocked' };
// The state for one airport, or null. For review pictures a copy served from
// this machine (localhost) may force it with ?feednotice=refused|blocked, as
// ?i18n=provenance is honoured there and nowhere else: on the real site the
// parameter does nothing, so no address can put the notice on a real screen.
function fidsFeedNoticeState(iata) {
  var k = String(iata || '').toUpperCase();
  if (!k) return null;
  var s = null;
  try {
    if (typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
      var m = /[?&]feednotice=(refused|blocked)(?:&|$)/.exec(location.search);
      if (m) s = m[1];
    }
  } catch (e) {}
  if (!s && Object.prototype.hasOwnProperty.call(AIRPORT_FEED_NOTICE, k)) s = AIRPORT_FEED_NOTICE[k];
  return Object.prototype.hasOwnProperty.call(FEED_NOTICE_STR, s) ? s : null;
}
// The airport's own name in one language, for the sentence. The store's
// 'apHdr' + code first: the boards and the phone app both read the store, so
// both print the same name. Then the board's own table (AP: its store entry,
// else its name as written), then what the caller prints for the airport,
// then the code. Never the city's short name of the header pill: it is the
// airport that answered, not the city.
function fidsFeedNoticeName(iata, lang, fallback) {
  var k = String(iata || '').toUpperCase();
  try {
    if (BoardStrings.entry('apHdr' + k)) { var own = BoardStrings.bs('apHdr' + k, lang); if (own) return own; }
  } catch (e) {}
  try {
    var a = (typeof AP !== 'undefined' && AP && AP[k]) || null;
    if (a && a.hdrKey) { var w = BoardStrings.fmt(a.hdrKey, lang, a.hdrName ? { NAME: a.hdrName } : null, true); if (w) return w; }
    if (a && a.name) return String(a.name);
  } catch (e2) {}
  return String(fallback || k);
}
// The store key of the words a down feed is announced with at this airport:
// the airport's notice when it has a state, else feedUnavailable.
function fidsFeedDownKey(iata) {
  var s = fidsFeedNoticeState(iata);
  return s ? FEED_NOTICE_STR[s] : 'feedUnavailable';
}
// THE ONE HELPER. What a surface says, in one language, when this airport's
// feed is down: the airport's sentence when it has a state, else the store's
// "Live data unavailable". With o.time (the clock time of the last list, as
// that surface writes it) the last update follows: after the sentence for a
// notice, inside the store's own feedStale line otherwise. Every passenger
// surface asks here (the boards through _fidsFeedPairHtml in fids-core.js,
// the phone app directly), so they cannot come to say different things.
function fidsFeedDownText(iata, lang, o) {
  o = o || {};
  var key = fidsFeedDownKey(iata), txt = '';
  try {
    if (key !== 'feedUnavailable') {
      txt = BoardStrings.fmt(key, lang, { AIRPORT: fidsFeedNoticeName(iata, lang, o.name) }, true) || '';
      // The last update follows the sentence as one piece (no-break spaces
      // inside it): a long sentence wraps, and the time must not be left
      // alone on a line of its own, cut off from "Last update".
      if (txt && o.time) txt += ' ' + String(BoardStrings.fmt('feedLastUpdate', lang, { TIME: o.time }, true)).replace(/ /g, '\u00A0');
    }
    if (!txt) txt = o.time ? BoardStrings.fmt('feedStale', lang, { TIME: o.time }, true) : BoardStrings.bs('feedUnavailable', lang);
  } catch (e) { txt = ''; }
  return txt;
}
try {
  window.AIRPORT_FEED_NOTICE = AIRPORT_FEED_NOTICE;
  window.fidsFeedNoticeState = fidsFeedNoticeState;
  window.fidsFeedNoticeName = fidsFeedNoticeName;
  window.fidsFeedDownKey = fidsFeedDownKey;
  window.fidsFeedDownText = fidsFeedDownText;
} catch (e) {}
// After one fetch: decide what it means and remember it.
function _feedSettle(iata, direction, out, err) {
  var dir = _feedDirOf(direction), lk = _feedListKey(direction);
  var note = _feedCallNote[iata + '|' + dir] || null;
  var rows = (out && Array.isArray(out[lk])) ? out[lk].length : 0;
  var now = Date.now();
  var failed = !!err || (!!note && (note.state === 'blocked' || note.state === 'error') && !rows);
  if (!failed && out) {
    if (note && (note.state === 'stale' || note.state === 'stale-local')) {
      _feedSetStatus(iata, dir, 'stale', note.asOf);
      if (note.state === 'stale' && note.asOf) {
        // The worker's copy is kept when it is newer than this screen's own.
        // An OLDER one never replaces it (another isolate's copy, see above).
        var have = _feedLgLoad(iata, dir, now);
        if (!have || have.asOf < note.asOf) _feedLgSave(iata, dir, out, note.asOf);
        // The airport's own stamp is another matter: no copy anywhere is
        // newer than the airport's last write, whenever it was fetched. A copy
        // of ours that claims a later time is re-dated to the stamp, at once
        // (the list is the worker's when that one is dated by the stamp too,
        // else our own, which was fetched after it).
        else if (note.dataAt && have.asOf > note.dataAt) {
          _feedLgSave(iata, dir, note.asOf >= note.dataAt ? out : have.out, note.dataAt, true);
        }
      }
    } else if (note && note.state === 'unavailable-local') {
      _feedSetStatus(iata, dir, 'unavailable', null, 'error');
    } else {
      _feedSetStatus(iata, dir, 'live', now);
      _feedLgSave(iata, dir, out, now);
    }
    return out;
  }
  var lg = _feedLgLoad(iata, dir, now);
  // A failure that carries a time: the worker knows when the airport last
  // wrote its list (a 503 has no other time to give). This screen's copy of
  // that list is no newer than that. A time ahead of this screen's own clock
  // is not believed: the clock is wrong, and nothing is re-dated by it.
  var stamp = note ? (note.dataAt || note.asOf) : null;
  var known = (note && (note.state === 'blocked' || note.state === 'error') && stamp && stamp < now) ? stamp : null;
  if (lg && known && known < lg.asOf) lg = (now - known < FEED_LG_MAX_MS) ? { asOf: known, out: lg.out } : null;
  if (lg) {
    try { console.warn('[FIDS] ' + iata + ' ' + direction + ' feed down (' + ((err && (err.feedDown || err.message)) || (note && note.state)) + ') — showing the last good list from ' + new Date(lg.asOf).toISOString()); } catch (e) {}
    _feedSetStatus(iata, dir, 'stale', lg.asOf);
    return lg.out;
  }
  try { console.warn('[FIDS] ' + iata + ' ' + direction + ' feed down, no last good list — live data unavailable'); } catch (e) {}
  _feedSetStatus(iata, dir, 'unavailable', (known && now - known < FEED_DOWN_TIME_MAX_MS) ? known : null,
    (err && err.feedDown) || (note && note.state) || 'error');
  var empty = {};
  empty[lk] = [];
  return empty;
}
// ── AERODATABOX ──────────────────────────────────────────────────────────
// v23823 — TWO DEAD CONSTANTS REMOVED.
// A base URL and a host for the banned provider were declared here and never
// referenced by anything. adbFetchWindow builds a fids-proxy URL and always
// did, so nothing changes behaviourally. But an unused constant holding that
// vendor hostname, shipped to every browser, is one careless edit away from
// being wired back to a provider that is banned and disconnected. The name is
// not written here either, for the same reason.
// ADB key removed — routed through secure proxy
function fmt12(d, tz) {
  // AeroDataBox expects local airport time IN 24-HOUR FORMAT in the URL
  // path. Do NOT use hour12:true here — the API rejects 12h-formatted
  // hours and the windowing breaks because "18:30" becomes "06:30".
  if (tz) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', { // i18n-ok: code
        timeZone: tz, year:'numeric', month:'2-digit', day:'2-digit',
        hour:'2-digit', minute:'2-digit', hour12: false // i18n-ok: code
      }).formatToParts(d);
      const get = type => parts.find(p => p.type === type).value;
      const hh = get('hour') === '24' ? '00' : get('hour');
      return `${get('year')}-${get('month')}-${get('day')}T${hh}:${get('minute')}`;
    } catch(e) {}
  }
  // Fallback: UTC
  const y=d.getUTCFullYear(),mo=String(d.getUTCMonth()+1).padStart(2,'0'),
    dd=String(d.getUTCDate()).padStart(2,'0'),hh=String(d.getUTCHours()).padStart(2,'0'),
    mm=String(d.getUTCMinutes()).padStart(2,'0');
  return `${y}-${mo}-${dd}T${hh}:${mm}`;
}
async function adbFetchWindow(iata, direction, fromStr, toStr) {
  const path = `/flights/airports/iata/${iata}/${fromStr}/${toStr}`
    + `?withLeg=true&direction=${direction}&withCancelled=true`
    + `&withCodeshared=false&withCargo=false&withPrivate=false&withLocation=true`;
  // All ADB calls routed through secure proxy
  const proxyUrl = `https://fids-proxy.n-leblanc1984.workers.dev${path}`;
  let lastErr = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const url = proxyUrl;
      const opts = {};
      console.log(`[FIDS] ADB fetch (attempt ${attempt+1}):`, url);
      const r = await adbPacedFetch(url, opts);
      if (r.status === 429) {
        console.warn(`[FIDS] Rate limited (429), waiting ${(attempt+1)*2}s...`);
        await new Promise(resolve => setTimeout(resolve, (attempt+1) * 2000));
        continue;
      }
      if (!r.ok) {
        let body = ''; try { body = await r.text(); } catch(e) {}
        // v23996 — the worker's "this feed is blocked / failing" is an answer,
        // not a blip: note it and stop, rather than ask twice more.
        let _fj = null; try { _fj = JSON.parse(body); } catch (e) {}
        if (_feedIsDown(r, _fj)) {
          _feedNote(iata, _feedDirOf(direction), r, _fj);
          throw Object.assign(_feedDownError(iata, _fj), { noRetry: true });
        }
        lastErr = `HTTP ${r.status} for ${iata} ${direction} [${fromStr} → ${toStr}]\n${body.slice(0,300)}`; // i18n-ok: debug
        console.error('[FIDS] ADB error:', lastErr);
        // Note: useProxy reference removed (no longer in scope; was throwing
        // ReferenceError in this error path and masking the actual API error).
        // All ADB calls already go through the proxy unconditionally.
        throw new Error(lastErr);
      }
      const json = await r.json();
      _feedNote(iata, _feedDirOf(direction), r, json);
      const count = direction === 'Departure' ? (json.departures||[]).length : (json.arrivals||[]).length;
      console.log(`[FIDS] ADB ${iata} ${direction} ${fromStr}→${toStr}: ${count} flights`);
      return json;
    } catch(e) {
      lastErr = e.message;
      if (e && e.noRetry) throw e;
      if (attempt < 2) { await new Promise(r=>setTimeout(r,1000)); continue; }
      throw e;
    }
  }
  throw new Error(lastErr || `Failed after 3 attempts for ${iata} ${direction}`);
}
// ── MCO terminal (A / B / C) ──────────────────────────────────────────
// The Terminal column should show the landside terminal (A/B/C) — where
// check-in and baggage claim live — NOT the airside concourse. The GOAA
// feed's own `terminal` letter is authoritative and preferred; this is only
// a fallback for rows the feed leaves blank, derived from MCO's published
// gate ranges. NOTE: gate→terminal ranges below are unverified — confirm
// against the live board.
function mcoTerminal(gate) {
  if (!gate) return null;
  const g = String(gate).trim().toUpperCase();
  if (g.charAt(0) === 'C') return 'C';                 // South Terminal (C-gates)
  const n = parseInt(g, 10);
  if (isNaN(n)) return null;
  if ((n >= 1  && n <= 29) || (n >= 100 && n <= 129)) return 'A';  // Airsides 1 & 2
  if ((n >= 30 && n <= 59) || (n >= 60  && n <= 99))  return 'B';  // Airsides 3 & 4
  return null;
}
// ── YQM (Moncton) native feed — cyqm.ca WordPress REST ────────────────
// The airport publishes its own flight list at
// /wp-json/ch-flight-data/v1/flights/{departures|arrivals}. No key, real
// unix timestamps, gate + human status strings. We fetch it straight from
// the board (a real browser sails past the site's Imperva CDN, and WP REST
// echoes CORS), map it into the ADB-native shape the rest of the pipeline
// expects, and skip AeroDataBox entirely for YQM.
// v24216 — Moncton's offset from UTC in minutes at the instant d (a Date), as
// the browser's own time-zone data gives it: -240 on AST, -180 on ADT. null
// when it cannot be read (no time-zone data, a browser without shortOffset):
// yqmTimeObj then keeps its AST guess, yqmWallS gives no time at all.
function yqmMonctonOffsetMin(d) {
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Moncton', timeZoneName: 'shortOffset' }).formatToParts(d); // i18n-ok: code
    const tz = (p.find((x) => x.type === 'timeZoneName') || {}).value || '';
    const m = tz.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (m) return (m[1] === '-' ? -1 : 1) * (parseInt(m[2], 10) * 60 + parseInt(m[3] || '0', 10));
  } catch (e) {}
  return null;
}
function yqmTimeObj(tsSeconds) {
  if (!tsSeconds || typeof tsSeconds !== 'number') return null;
  const d = new Date(tsSeconds * 1000);
  if (isNaN(d.getTime())) return null;
  // cyqm.ca's localTimestamp is the Moncton WALL-CLOCK time encoded as a UTC
  // epoch (5:20 PM local == 17:20 "UTC" here). So read the epoch's UTC parts
  // directly — those already ARE the local clock — and stamp Moncton's offset.
  // Do NOT timezone-convert (that would shift the displayed time wrongly).
  const Y = d.getUTCFullYear(), Mo = String(d.getUTCMonth() + 1).padStart(2, '0'), Da = String(d.getUTCDate()).padStart(2, '0');
  const H = String(d.getUTCHours()).padStart(2, '0'), Mi = String(d.getUTCMinutes()).padStart(2, '0'), S = String(d.getUTCSeconds()).padStart(2, '0');
  let off = '-04:00';
  const offMin = yqmMonctonOffsetMin(d);
  if (offMin != null) {
    const a = Math.abs(offMin);
    off = `${offMin < 0 ? '-' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
  }
  const local = `${Y}-${Mo}-${Da} ${H}:${Mi}:${S}${off}`;
  let utc = local;
  try { utc = new Date(`${Y}-${Mo}-${Da}T${H}:${Mi}:${S}${off}`).toISOString().slice(0, 19).replace('T', ' ') + '+00:00'; } catch (e) {}
  return { local, utc };
}
// "5:20 PM" -> minutes since midnight (for computing the revised delta).
function yqmClockToMin(s) {
  const m = String(s || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return null;
  let h = parseInt(m[1], 10); const min = parseInt(m[2], 10);
  const ap = (m[3] || '').toUpperCase();
  if (ap === 'PM' && h !== 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return h * 60 + min;
}
// v23968 — THE AIRPORT'S OWN NEUTRAL WORD, KEPT. Every adapter used to fold
// "On Time", "Expected", "Scheduled" and a blank status into one 'scheduled',
// and adbStatus then made "On time" out of it by the clock (90 minutes before
// a departure, 60 before an arrival). So a gate whose feed said only
// "Scheduled", or nothing at all, printed "On Time | À l'heure": a claim the
// airport never made. The feed's word now travels through: "On Time" (and
// "OnTime", "ON TIME") is 'ontime', "Expected" is 'expected', and
// "Scheduled" or nothing is 'scheduled' — at every moment, on the gate and the
// departures board alike. A revised time still makes Delayed or Early
// (adbStatus), as before. The worker's adapters use the same rule
// (neutralStatus in workers/fids-proxy.js).
function fidsNeutralWord(s) {
  const t = String(s || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (t.includes('ontime')) return 'ontime';
  if (t.includes('expected')) return 'expected';
  return 'scheduled';
}
try { if (typeof window !== 'undefined') window.fidsNeutralWord = fidsNeutralWord; } catch (e) {}
// Map the human status string ("Departed at 8:20 PM", "On Time", …) onto
// the lowercase keywords the board keys on.
// v23925 — THE BOARD NOW PRINTS ONLY THE AIRPORT'S WORD (adbStatus no longer
// makes boarding, final call or gate closed from the clock), so the adapters
// must stop replacing that word with a different one: Moncton's "Final call"
// and "Last call" are 'final' (they read "Boarding"), Tampa's GC and Toronto
// Pearson's GTC are 'gateclosed' (they read "Boarding" too).
function yqmStatus(s) {
  const t = String(s || '').toLowerCase();
  if (t.includes('cancel')) return 'cancelled';
  if (t.includes('divert')) return 'diverted';
  // v23968 — Moncton says a bare "Closed" once its gate has closed (WS813,
  // 2026-10-04 18:00, after "Pre-Boarding" and before "Departed at"). It fell
  // through to the neutral word and read Scheduled on a closed gate.
  if (t.includes('gate closed') || /^\s*closed\s*$/.test(t)) return 'gateclosed';
  if (t.includes('final call') || t.includes('last call')) return 'final';
  if (t.includes('board')) return 'boarding';
  if (t.includes('depart')) return 'departed';
  // v24120 — LANDED IS NOT AT THE GATE. A "land" word used to be 'arrived',
  // and the boards read 'arrived' as on its blocks: the gate card said
  // "Arrived at the gate" for an aeroplane still rolling out. "Landed" is
  // 'landed' now (down, not on the stand), as in the worker (yhzStatus);
  // "Arrived" stays 'arrived'. The adapters below split the same way.
  if (t.includes('arriv')) return 'arrived';
  if (t.includes('land')) return 'landed';
  if (t.includes('delay')) return 'delayed';
  return fidsNeutralWord(t);   // v23968 — "OnTime" / "Expected" / "Scheduled" or ""
}
// BD 61 — LANDED FROM OUR OWN LIVE DATA (Moncton). The worker hands an arrival
// row the touchdown its own FR24 fixes saw at the field (liveDown, see
// yqmLiveFold in workers/fids-proxy.js). yqmToAdbFlight makes it exactly the
// row cyqm.ca itself sends for "Landed at 11:57 PM": status 'landed', the
// touchdown as the revised time, _claimTimed; never 'arrived', which stays the
// airport's own word. A row that already says Arrived or Landed keeps its
// word and time and carries the touchdown only as the hidden _liveDown (the
// gate's caption time). This page keeps every note it was given
// (_YQM_LIVE_KEPT, by flight and scheduled time, 30 hours from the touchdown),
// so a later answer without it (an isolate on an older copy, a lost KV write,
// the worker's last good copy) never steps a Landed row back to Delayed.
var _YQM_LIVE_KEPT = {};
// v24216 — DEPARTED FROM OUR OWN RECEIVER (Moncton). The departures side of BD
// 61. AC7995 on 2026-12-13, due 11:10, cyqm.ca still saying "Delayed until
// 11:18 AM": the receiver heard it climb out at 11:36, and the board kept the
// airport's own Delayed until its three-hour stop. The site Worker now keeps a
// note of each Moncton departure heard taking off (/traffic/YQM/takeoffs, see
// TAKEOFFS in workers/home-planes.js), yqmFoldTakeoffs hands it to the one row
// it fits (liveUp), and yqmToAdbFlight makes that row exactly the row cyqm.ca
// itself sends for "Departed at 11:36 AM": status 'departed', the takeoff as
// the revised time, _claimTimed. The airport's own Departed keeps its word and
// time; Cancelled and Diverted win. This page keeps every note it used
// (_YQM_LIVE_UP_KEPT, by flight and scheduled time, 30 hours from the
// takeoff), so a later answer without it never steps the row back to Delayed,
// and each use checks the note against the row's times again: a flight the
// airport re-times past the takeoff (an air return) goes back to the
// airport's word.
var _YQM_LIVE_UP_KEPT = {};
function yqmToAdbFlight(f, direction) {
  if (!f || typeof f !== 'object') return null;
  const isDep = direction === 'Departure';
  const number = String(f.flightId || ((f.airlineCode || '') + (f.flightNumber || ''))).trim();
  if (!number) return null;
  const sched = yqmTimeObj(f.localTimestamp);
  // Revised time: derive from the actualTime string when it differs from
  // scheduled (delta in minutes off the scheduled unix ts).
  let revised = null;
  let revDelta = 0;   // v24216 — minutes off the schedule, for the takeoff window below
  const schedMin = yqmClockToMin(f.scheduledTime);
  const actMin = yqmClockToMin(f.actualTime);
  if (sched && f.localTimestamp && schedMin != null && actMin != null && actMin !== schedMin) {
    let delta = actMin - schedMin;
    if (delta < -720) delta += 1440;   // rolled past midnight
    // v24107 — and back over it, as the worker's farArrYqmRows does: AC1986
    // due 12:08 AM, "Arrived at 11:48 PM" the evening before, is 20 minutes
    // early, not a day late.
    else if (delta > 720) delta -= 1440;
    revDelta = delta;
    revised = yqmTimeObj(f.localTimestamp + delta * 60);
  }
  const airline = { iata: (f.airlineCode || '').toUpperCase() || null, icao: null, name: f.airlineName || null };
  const home = { iata: 'YQM', icao: 'CYQM', name: 'Moncton' };
  const other = { iata: (f.airportCode || '').toUpperCase() || null, icao: null, name: f.airportCity || null };
  const homeSide = {
    airport: home,
    terminal: f.terminal || null,
    gate: f.gate || null,
    scheduledTime: sched,
    ...(revised ? { revisedTime: revised } : {}),
    airline, quality: ['Live']
  };
  // v23233 — no fabricated far-side time: the feed only knows the local
  // movement clock, and echoing it painted every card "Arr == Dep".
  const otherSide = { airport: other, airline, quality: ['Live'] };
  const out = {
    number,
    callSign: null,
    status: yqmStatus(f.status),
    codeshareStatus: 'IsOperator',
    isCargo: false,
    departure: isDep ? homeSide : otherSide,
    arrival: isDep ? otherSide : homeSide,
    // v24107 — "Arrived at 9:47 PM" carries its own time (read into the
    // revised time above), so a word far ahead of it is not believed (adbStatus,
    // _ADB_CLAIM_AHEAD_TIMED_MS). A bare "Arrived" or "Departed" carries only
    // the schedule (cyqm.ca adds "at" exactly when the time differs; Porter's
    // early and on-time movements come bare), so it is left to the list's own
    // margin like any row that keeps its schedule.
    ...(revised ? { _claimTimed: true } : {}),
    // v24294 — the status the worker stamped on the row (_st, see yqmStampText
    // in workers/fids-proxy.js), carried to the board, the phone and the
    // Studio, which read it only while it fits the row as mapped here
    // (FidsStatus.servedCode): a touchdown or takeoff this page knows and the
    // answer did not (the memories below) changes the row, and its own rules
    // decide. Names nothing outside the row, so the harnesses that lift this
    // function alone keep running; the worker runs a copy of this function.
    ...(f._st && typeof f._st === 'object' && !Array.isArray(f._st) ? { _st: f._st } : {})
  };
  // v23918 — a row the worker kept after cyqm.ca dropped it ("remembered",
  // see yqmWithMemory in workers/fids-proxy.js). Mapped exactly like a live
  // row: its status is the feed's own "Arrived at 9:47 PM" / "Departed at
  // 6:33 AM", so it reaches the gate maps as 'arrived' / 'departed' — an
  // explicit status adbStatusInferred never marks _stInferred — and the flag
  // only says which list it belongs in (see the YQM branch of adbFetch).
  if (f.remembered === true) out._yqmRemembered = true;
  // BD 61 — the touchdown our own live data saw (see _YQM_LIVE_KEPT above):
  // arrivals only, never a remembered, cancelled or diverted row.
  if (!isDep && f.remembered !== true && !/cancel|divert/i.test(String(f.status || ''))) {
    const okNote = (n) => !!(n && typeof n === 'object' && Number(n.t) > 0 && Number(n.w) > 0);
    let ld = okNote(f.liveDown) ? f.liveDown : null;
    const kept = (typeof _YQM_LIVE_KEPT === 'object' && _YQM_LIVE_KEPT) ? _YQM_LIVE_KEPT : null;
    if (kept) {
      const kk = number + '|' + f.localTimestamp, nowMs = Date.now();
      if (ld) {
        // Merged with what the page kept, never replaced by a weaker note: of
        // two touchdowns the earlier stays, as the worker's liveMoveMerge
        // keeps it, and the same landing keeps its stand once seen (a lost KV
        // write can hand back st 0). v24302 - within 15 minutes it is the same
        // landing, told a little apart by our receiver and by a screen that
        // followed it, whichever came first.
        const was = (okNote(kept[kk]) && nowMs - Number(kept[kk].t) * 1000 <= 30 * 3600000) ? kept[kk] : null;
        if (was) {
          const near = Math.abs(Number(was.t) - Number(ld.t)) < 900;
          const first = Number(was.t) < Number(ld.t) ? was : ld;
          ld = Object.assign({}, first, { st: (near ? (Number(was.st) > 0 || Number(ld.st) > 0) : Number(first.st) > 0) ? 1 : 0 });
        }
        kept[kk] = ld;
        for (const k in kept) {
          if (Object.prototype.hasOwnProperty.call(kept, k) && !(nowMs - Number(kept[k].t) * 1000 <= 30 * 3600000)) delete kept[k];
        }
      } else if (okNote(kept[kk]) && nowMs - Number(kept[kk].t) * 1000 <= 30 * 3600000) {
        ld = kept[kk];
      }
    }
    if (ld) {
      out._liveDown = { t: Number(ld.t) * 1000, st: !!ld.st };
      const down = yqmTimeObj(Number(ld.w));
      if (down && !/arriv|land/i.test(String(f.status || ''))) {
        out.status = 'landed';
        homeSide.revisedTime = down;
        out._claimTimed = true;
      }
    }
  }
  // v24216 — the takeoff our own receiver heard (see _YQM_LIVE_UP_KEPT above):
  // departures only, never a remembered, cancelled or diverted row. The note
  // must fall between 30 minutes before the row's expected time and 3 hours
  // after its schedule (DEPART_TRAIL_HRS in fids-core.js), checked here every
  // time, for a kept note too. Only yqmTimeObj is called, and the page memory
  // is reached through typeof, so the harnesses that lift this function alone
  // keep running.
  if (isDep && f.remembered !== true && typeof f.localTimestamp === 'number' && !/cancel|divert/i.test(String(f.status || ''))) {
    const okUp = (n) => !!(n && typeof n === 'object' && Number(n.t) > 0 && Number(n.w) > 0);
    const inWin = (n) => Number(n.w) >= f.localTimestamp + revDelta * 60 - 1800 && Number(n.w) <= f.localTimestamp + Math.max(0, revDelta * 60) + 3 * 3600;
    let lu = (okUp(f.liveUp) && inWin(f.liveUp)) ? f.liveUp : null;
    const keptUp = (typeof _YQM_LIVE_UP_KEPT === 'object' && _YQM_LIVE_UP_KEPT) ? _YQM_LIVE_UP_KEPT : null;
    if (keptUp) {
      const kk = number + '|' + f.localTimestamp, nowMs = Date.now();
      const fresh = (n) => okUp(n) && nowMs - Number(n.t) * 1000 <= 30 * 3600000;
      for (const k in keptUp) {
        if (Object.prototype.hasOwnProperty.call(keptUp, k) && !fresh(keptUp[k])) delete keptUp[k];
      }
      const was = keptUp[kk] || null;
      // Of two takeoffs for the same row the earlier stays, as the Worker
      // keeps the earliest.
      if (lu && !(was && Number(was.t) <= Number(lu.t))) keptUp[kk] = { w: Number(lu.w), t: Number(lu.t) };
      // the earliest of this answer's note and the kept one that still fits
      const best = [lu, keptUp[kk] || null].filter((n) => n && inWin(n)).sort((a, b) => Number(a.t) - Number(b.t))[0];
      lu = best || null;
    }
    if (lu) {
      out._liveUp = { t: Number(lu.t) * 1000 };
      const up = yqmTimeObj(Number(lu.w));
      if (up && !/depart/i.test(String(f.status || ''))) {
        out.status = 'departed';
        homeSide.revisedTime = up;
        out._claimTimed = true;
      }
    }
  }
  return out;
}
// v23918 — THE ROWS THE WORKER REMEMBERED ARE EVIDENCE, NOT BOARD ROWS. They
// are last evening's landings and this morning's departures that cyqm.ca no
// longer lists. The departures and arrivals boards keep showing exactly what
// the airport lists, so these are set aside (`kept`) for the gate maps'
// evidence rules alone (window._yqmRemembered, read by _gateFeedKept in
// fids-core.js); both lists are mapped by yqmToAdbFlight, the same way.
function yqmSplitRemembered(rows, direction) {
  const list = [], kept = [];
  for (const f of (Array.isArray(rows) ? rows : [])) {
    const m = yqmToAdbFlight(f, direction);
    if (!m) continue;
    if (f.remembered === true) kept.push(m); else list.push(m);
  }
  return { list, kept };
}
// v24216 — THE TAKEOFF NOTES OF THE SITE WORKER (see _YQM_LIVE_UP_KEPT above).
// A UTC instant in seconds as the Moncton wall clock written as UTC, the way
// cyqm.ca writes localTimestamp (yqmMonctonOffsetMin, as yqmTimeObj reads
// it). null when the offset cannot be read: no guess, since an AST guess in
// daylight time would print the takeoff an hour early; the note is then not
// used (yqmFoldTakeoffs).
function yqmWallS(utcS) {
  const offMin = yqmMonctonOffsetMin(new Date(utcS * 1000));
  return offMin == null ? null : utcS + offMin * 60;
}
// The notes, from the page's own site (the Worker that serves it), for the
// departures list only: http(s) pages only, 3 s at most, asked once a minute
// at most; anything that goes wrong is no notes, and the board is as before.
var _yqmTakeoffsAsked = null;
function yqmTakeoffNotes() {
  try {
    if (typeof location === 'undefined' || !/^https?:$/.test(String(location.protocol || ''))) return Promise.resolve([]);
    if (typeof fetch !== 'function') return Promise.resolve([]);
    const nowMs = Date.now();
    if (_yqmTakeoffsAsked && nowMs - _yqmTakeoffsAsked.at >= 0 && nowMs - _yqmTakeoffsAsked.at < 60000) return _yqmTakeoffsAsked.p;
    const ctl = (typeof AbortController === 'function') ? new AbortController() : null;
    let timer = null;
    const late = new Promise((rs) => { timer = setTimeout(() => { try { if (ctl) ctl.abort(); } catch (eA) {} rs(null); }, 3000); });
    const ask = fetch('/traffic/YQM/takeoffs', Object.assign({ headers: { 'Accept': 'application/json' }, credentials: 'same-origin' }, ctl ? { signal: ctl.signal } : {}))
      .then((r) => (r && r.ok ? r.json() : null));
    const p = Promise.race([ask, late])
      .then((j) => (j && j.ap === 'YQM' && Array.isArray(j.takeoffs) ? j.takeoffs : []))
      .catch(() => [])
      .then((list) => { try { clearTimeout(timer); } catch (eT) {} return list; });
    _yqmTakeoffsAsked = { at: nowMs, p };
    return p;
  } catch (e) {
    return Promise.resolve([]);
  }
}
// Each note to the one cyqm.ca departure row it fits, as liveUp {w, t, cs,
// by}. A note fits a row that is not remembered, cancelled or diverted, flies
// to the note's destination, carries the callsign's number (the same digits,
// or a Jazz JZA callsign that drops the first of four digits: JZA995 is
// AC7995, as adsbRowMatches in workers/fids-proxy.js reads it), and when the
// takeoff falls between 30 minutes before the row's expected time and 3 hours
// after its schedule (DEPART_TRAIL_HRS in fids-core.js). A note whose Moncton
// time cannot be read (yqmWallS null) fits no row. Several notes for one row:
// the nearest the expected time; each note goes to one row only. Pure.
function yqmFoldTakeoffs(rows, notes) {
  const list = Array.isArray(rows) ? rows : [];
  const ns = (Array.isArray(notes) ? notes : []).filter((n) => n && typeof n.cs === 'string' && /^[A-Z]{3}\d{1,4}[A-Z]{0,2}$/.test(n.cs)
    && typeof n.to === 'string' && /^[A-Z]{3}$/.test(n.to) && typeof n.up === 'number' && n.up > 0);
  if (!ns.length || !list.length) return list;
  const pairs = [];
  list.forEach((f, i) => {
    if (!f || typeof f !== 'object' || f.remembered === true || typeof f.localTimestamp !== 'number') return;
    if (/cancel|divert/i.test(String(f.status || ''))) return;
    const num = String(f.flightNumber || String(f.flightId || '').replace(/^[A-Z0-9]{2}(?=\d)/i, '')).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    if (!num) return;
    const dest = String(f.airportCode || '').toUpperCase();
    let exp = f.localTimestamp;
    const sM = yqmClockToMin(f.scheduledTime), aM = yqmClockToMin(f.actualTime);
    if (sM != null && aM != null && aM !== sM) {
      let delta = aM - sM;
      if (delta < -720) delta += 1440; else if (delta > 720) delta -= 1440;
      exp = f.localTimestamp + delta * 60;
    }
    ns.forEach((n, j) => {
      if (n.to !== dest) return;
      const digits = n.cs.slice(3).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
      const jazzShort = n.cs.slice(0, 3) === 'JZA' && num.length === 4 && digits === num.slice(1);
      if (digits !== num && !jazzShort) return;
      const w = yqmWallS(n.up);
      if (w == null) return;
      if (w < exp - 1800 || w > Math.max(exp, f.localTimestamp) + 3 * 3600) return;
      pairs.push({ i, j, w, gap: Math.abs(w - exp) });
    });
  });
  if (!pairs.length) return list;
  pairs.sort((a, b) => a.gap - b.gap);
  const rowTaken = {}, noteTaken = {}, got = {};
  for (const pr of pairs) {
    if (rowTaken[pr.i] || noteTaken[pr.j]) continue;
    rowTaken[pr.i] = noteTaken[pr.j] = true;
    got[pr.i] = { w: pr.w, t: ns[pr.j].up, cs: ns[pr.j].cs, by: 'rx' };
  }
  return list.map((f, i) => (got[i] ? Object.assign({}, f, { liveUp: got[i] }) : f));
}
// ── TPA (Tampa) native feed — tampaairport.../api/flight-status ────────
// One endpoint returns BOTH directions (adi: "D"/"A"), with airside
// (A/C/E/F concourses) and real baggage-claim numbers. Times are ISO local
// (Eastern) strings with no offset.
// v24295 - the Eastern offset (America/New_York) at the instant ref, as the
// time zone data of the browser gives it ("-04:00" or "-05:00"); null when
// it cannot be read. tpaTimeObj asks it at the wall clock read as UTC. The
// worker answers the same question without a new Intl line (its own
// fidsEasternOffset, from tzOffsetAt in workers/fids-proxy.js) when it
// stamps the rows of the own lists (tests/own-route-status.test.js).
function fidsEasternOffset(ref) {
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' }).formatToParts(ref); // i18n-ok: code
    const tz = (p.find((x) => x.type === 'timeZoneName') || {}).value || '';
    const mm = tz.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (mm) return `${mm[1]}${mm[2].padStart(2, '0')}:${(mm[3] || '00')}`;
  } catch (e) {}
  return null;
}
function tpaTimeObj(isoLocal) {
  const m = String(isoLocal || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const Y = m[1], Mo = m[2], Da = m[3], H = m[4], Mi = m[5], S = m[6] || '00';
  // The string is the Tampa wall clock; stamp the Eastern offset for that date.
  const ref = new Date(`${Y}-${Mo}-${Da}T${H}:${Mi}:${S}Z`);
  const off = fidsEasternOffset(ref) || '-05:00';
  const local = `${Y}-${Mo}-${Da} ${H}:${Mi}:${S}${off}`;
  let utc = local;
  try { utc = new Date(`${Y}-${Mo}-${Da}T${H}:${Mi}:${S}${off}`).toISOString().slice(0, 19).replace('T', ' ') + '+00:00'; } catch (e) {}
  return { local, utc };
}
function tpaStatus(code, content) {
  const c = String(code || '').toUpperCase();
  if (c === 'CX') return 'cancelled';
  if (c === 'DV') return 'diverted';
  if (c === 'DP') return 'departed';
  if (c === 'AR' || c === 'AB' || c === 'AN' || c === 'OB' || c === 'BC') return 'arrived';
  if (c === 'DL') return 'delayed';
  if (c === 'GC') return 'gateclosed';   // v23925 — gate closed, not boarding (see yqmStatus)
  if (c === 'BO') return 'boarding';
  const t = String(content || '').replace(/&nbsp;/g, ' ').toLowerCase();
  if (t.includes('cancel')) return 'cancelled';
  if (t.includes('divert')) return 'diverted';
  if (t.includes('depart')) return 'departed';
  if (t.includes('bag') || t.includes('arriv')) return 'arrived';
  if (t.includes('land')) return 'landed';   // v24120 — see yqmStatus
  if (t.includes('delay')) return 'delayed';
  if (t.includes('board')) return 'boarding';
  return fidsNeutralWord(t);   // v23968 — the feed's own neutral word
}
function tpaToAdbFlight(f) {
  if (!f || typeof f !== 'object') return null;
  const isDep = String(f.adi || '').toUpperCase() === 'D';
  const _c = (o) => (o && o.content != null ? String(o.content).trim() : '');
  // Codeshare rows pack linecode/number/line as LISTS (arrays or comma-joined
  // strings). Blind String() concatenation shipped flights like ",KL2385,7157"
  // to the board — no recognizable carrier, broken logo, dead branding (seen in
  // the TPA Belt 6 screenshot). Tokenize every multi-value field and pick ONE
  // primary flight instead.
  const _toks = (o) => {
    if (!o || o.content == null) return [];
    const raw = Array.isArray(o.content) ? o.content : String(o.content).split(',');
    return raw.map((x) => String(x == null ? '' : x).trim()).filter(Boolean);
  };
  const _codes = _toks(f.linecode).map((c) => c.toUpperCase().replace(/\s+/g, ''));
  const _numToks = _toks(f.number).map((n) => n.toUpperCase().replace(/\s+/g, ''));
  const _names = _toks(f.line);
  // "KL2385" carries its own carrier; a bare "358"/"7157" borrows the linecode
  // at its position (or the row's only linecode). Primary = the first token
  // that resolves to carrier+number, preferring the row's lead linecode so the
  // operator brands the row, not a codeshare partner.
  const _cands = [];
  for (let _i = 0; _i < _numToks.length; _i++) {
    const _m = _numToks[_i].match(/^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])?(\d+[A-Z]?)$/);
    if (!_m || !_m[2]) continue;
    const _cc = _m[1] || _codes[_i] || (_codes.length === 1 ? _codes[0] : '');
    _cands.push({ code: _cc, num: _m[2], name: _names[_i] || _names[0] || '' });
  }
  const _lead = _codes[0] || '';
  const _pick = (_lead && _cands.find((p) => p.code === _lead))
    || _cands.find((p) => p.code)
    || _cands[0] || null;
  const code = _pick ? _pick.code : _lead;
  const num = _pick ? _pick.num : (_numToks[0] || '');
  const number = (code + num) || num;
  if (!number) return null;
  const sched = tpaTimeObj(f.schedule && f.schedule.original);
  const actualIso = f.actual && f.actual.original;
  const revised = (actualIso && f.schedule && actualIso !== f.schedule.original) ? tpaTimeObj(actualIso) : null;
  const airline = { iata: code || null, icao: null, name: (_pick && _pick.name) || _names[0] || null };
  const home = { iata: 'TPA', icao: 'KTPA', name: 'Tampa' };
  // Through-flights list EVERY stop in city (code AND content can be lists).
  // The airport code must be the FIRST stop only — "SFO,LAS" resolved to no
  // airport at all, which killed the weather column and the IATA chip on
  // multi-stop rows. The display name keeps
  // the full comma list so the destination flip can cycle leg by leg.
  const _cityCodesRaw = (f.city && f.city.code != null) ? f.city.code : '';
  const _cityCodes = (Array.isArray(_cityCodesRaw) ? _cityCodesRaw : String(_cityCodesRaw).split(','))
    .map((x) => String(x == null ? '' : x).trim().toUpperCase()).filter(Boolean);
  // TPA's own list convention (production-proven: 'Denver, Reno',
  // 'Richmond, Las Vegas'): commas separate STOPS; qualifiers use ' - '
  // ('Houston - Intercontinental'). So a comma in city content IS a stop
  // list, array or string alike.
  // ' - Intercontinental' / ' - O'Hare' qualify the airport, not the city; a
  // board shows the city. Dropped at ingest so every surface — row,
  // gate rail, right card, flip — reads the same clean name.
  const _cityNames = _toks(f.city).map(function (n) {
    return (typeof _cityFromStopLabel === 'function') ? _cityFromStopLabel(n) : n;
  });
  const cityCode = _cityCodes[0] || null;
  // Airport identity = the FIRST stop only. Its name (not a joined list)
  // feeds the ingest's existing reverse-lookup when the feed omits the
  // code, which is what weather, the arrival estimate and the map key on.
  const other = { iata: cityCode, icao: null, name: _cityNames[0] || null };
  // Route list = the feed's own array (codes when it has them, names
  // always) — the flip renders from THIS, never from re-parsed display
  // text. Chip stays off for legs whose code the feed didn't provide.
  const _stopCount = Math.max(_cityCodes.length, _cityNames.length);
  const _stopsList = (_stopCount > 1)
    ? Array.from({ length: _stopCount }, (_, i) => ({ iata: _cityCodes[i] || '', city: _cityNames[i] || '' }))
    : null;
  const claim = _c(f.claim);
  const homeSide = {
    airport: home,
    terminal: (f.airside || '').toUpperCase() || null,     // A/C/E/F concourse
    gate: _c(f.gate) || null,
    ...(!isDep && claim ? { baggageBelt: claim } : {}),     // real carousel # on arrivals
    scheduledTime: sched,
    ...(revised ? { revisedTime: revised } : {}),
    airline, quality: ['Live']
  };
  // v23233 — no fabricated far-side time: the feed only knows the local
  // movement clock, and echoing it painted every card "Arr == Dep".
  const otherSide = { airport: other, airline, quality: ['Live'] };
  return {
    number, callSign: null,
    status: tpaStatus(f.status && f.status.code, f.status && f.status.content),
    codeshareStatus: 'IsOperator', isCargo: false,
    departure: isDep ? homeSide : otherSide,
    arrival: isDep ? otherSide : homeSide,
    ...(_stopsList ? { _stops: _stopsList } : {})
  };
}
// ── YYZ (Toronto Pearson) native feed — torontopearson.com/api/flightsapidata ──
// One list per direction (type=DEP / type=ARR), a full-day snapshot. Times are
// ISO-8601 with the Eastern offset baked in (schTime scheduled, latestTm
// estimated), so adbTs/adbHHMM read them directly — no custom tz handling.
// routes[] lists any via-stops then the final endpoint (destination for DEP,
// origin for ARR). carousel = baggage belt on arrivals. term = T1 / T3.
// Toronto nests every codeshare inside one operating row's `ids[]`, so there
// are NO duplicate codeshare rows to filter — each row is the operator.
function yyzIataFromId2(id2) {
  // id2 is the IATA flight id: "AA1111", "F81600", "2T604", "G36616", "AC7884".
  const m = String(id2 || '').match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])/);
  return m ? m[0] : '';
}
function yyzStatus(code) {
  const c = String(code || '').toUpperCase();
  if (c === 'CAN') return 'cancelled';
  if (c === 'DIV') return 'diverted';
  if (c === 'DEL') return 'delayed';
  if (c === 'DEP') return 'departed';
  if (c === 'GTC') return 'gateclosed';   // v23925 — gate closed, not boarding (see yqmStatus)
  // v23925 — GTO, by its pair with GTC, is "gate open": the agent is at the
  // gate, nobody has been called. The board prints only the airport's word,
  // and "gate open" is not "boarding", so it stays neutral (the board then
  // reads On time / Scheduled by its time) instead of opening NOW BOARDING
  // and the gate's boarding hold on a word the airport did not say.
  if (c === 'GTO') return 'scheduled';
  if (c === 'BRD' || c === 'BOR' || c === 'BOA' || c === 'FBO') return 'boarding';
  if (c === 'ARR' || c === 'BAG' || c === 'ONB') return 'arrived';
  // v24120 — LDD and LND are the Pearson word Landed: down, not on the stand (see yqmStatus).
  if (c === 'LDD' || c === 'LND') return 'landed';
  // v23968 — ONT is Pearson's "on time" and reads On time; SKD/ETD
  // (scheduled / estimated) and anything else read Scheduled.
  if (c === 'ONT') return 'ontime';
  return 'scheduled';
}
function yyzToAdbFlight(f) {
  if (!f || typeof f !== 'object') return null;
  const isDep = String(f.type || '').toUpperCase() === 'DEP';
  const number = String(f.id2 || f.id || '').trim().toUpperCase();
  if (!number) return null;
  const iata = yyzIataFromId2(number);
  const airline = { iata: iata || null, icao: (f.alCode || '').toUpperCase() || null, name: f.al || null };
  const sched = f.schTime ? { local: f.schTime, utc: f.schTime } : null;
  if (!sched) return null;
  const revised = (f.latestTm && f.latestTm !== f.schTime) ? { local: f.latestTm, utc: f.latestTm } : null;
  const routes = Array.isArray(f.routes) ? f.routes : [];
  // DEP: destination = last route (final), via = earlier stops.
  // ARR: origin = first route, via = later stops.
  let otherR, viaR;
  if (isDep) { otherR = routes[routes.length - 1]; viaR = routes.slice(0, -1); }
  else       { otherR = routes[0];                 viaR = routes.slice(1); }
  const other = otherR
    ? { iata: (otherR.code || '').toUpperCase() || null, icao: null, name: otherR.name || otherR.city || null }
    : { iata: null, icao: null, name: null };
  const home = { iata: 'YYZ', icao: 'CYYZ', name: 'Toronto Pearson' };
  const term = (f.term || '').toUpperCase() || null;          // T1 / T3
  const carousel = (f.carousel != null && f.carousel !== '') ? String(f.carousel) : '';
  const homeSide = {
    airport: home,
    terminal: term,
    gate: (f.gate || '') || null,
    ...(!isDep && carousel ? { baggageBelt: carousel } : {}),  // real belt on arrivals
    scheduledTime: sched,
    ...(revised ? { revisedTime: revised } : {}),
    airline, quality: ['Live']
  };
  // v23233 — no fabricated far-side time: the feed only knows the local
  // movement clock, and echoing it painted every card "Arr == Dep".
  const otherSide = { airport: other, airline, quality: ['Live'] };
  const out = {
    number, callSign: (f.id || null),
    status: yyzStatus(f.status),
    codeshareStatus: 'IsOperator', isCargo: false,
    departure: isDep ? homeSide : otherSide,
    arrival: isDep ? otherSide : homeSide,
    // v24107 — Pearson writes the actual time into latestTm when a flight
    // lands or leaves (183 of 185 arrived rows on 2026-11-02, the other two
    // its slips), so an arrived or departed word far ahead of the row's own
    // time is not believed (adbStatus, _ADB_CLAIM_AHEAD_TIMED_MS).
    _claimTimed: true,
    ...(f._st && typeof f._st === 'object' && !Array.isArray(f._st) ? { _st: f._st } : {}),
    ...(f._gt && typeof f._gt === 'object' && !Array.isArray(f._gt) ? { _gt: f._gt } : {})
  };
  // Via routing (intermediate stop) — reuse the generic "via <city>" label.
  if (viaR.length) {
    const viaCity = viaR.map(r => (r && (r.city || r.code) || '')).filter(Boolean).join(', ');
    if (viaCity) out._mcoViaStop = viaCity;
    // Feed-code stop list (route order) for the leg-by-leg flip.
    const _yyzStops = routes
      .map(r => ({ iata: String((r && r.code) || '').toUpperCase(), city: (r && (r.city || r.name)) || '' }))
      .filter(s => s.iata || s.city);
    if (_yyzStops.length > 1) out._stops = _yyzStops;
  }
  return out;
}

// ── YUL (Montréal-Trudeau) — ADM apex feed ──────────────────────────────
// The fids-proxy /flights/yul route makes ADM's guest getFlights apex call
// server-side (no CORS upstream, WAF-sensitive headers) and returns raw
// rows; this maps each into the ADB-native shape the board parses.
// Status vocabulary counted off the live feed: On time / Delayed / Early /
// Cancelled / Departed / Arrived.
function yulStatus(s) {
  const t = String(s || '').trim().toLowerCase();
  if (t.includes('cancel')) return 'cancelled';
  if (t.includes('divert')) return 'diverted';
  if (t.includes('delay')) return 'delayed';
  if (t.includes('early')) return 'early';
  if (t.includes('depart')) return 'departed';
  if (t.includes('arriv')) return 'arrived';
  if (t.includes('land')) return 'landed';   // v24120 — see yqmStatus
  return fidsNeutralWord(t);   // v23968 — the feed's own neutral word
}
// "AC7738" → "AC" (two-char IATA airline designator, letter+digit forms too)
function yulAirlineIata(number) {
  const m = String(number || '').trim().toUpperCase().match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?\d/);
  return m ? m[1] : '';
}
// v23944 — WHO OPERATES IT, FROM MONTRÉAL'S OWN RECORD. ADM prefixes each
// row's FlightId with a carrier code ("[1004JZA7932YULYQB"). The prefix is
// evidence only when it is the flight's ONLY record and not ACA: every AC77xx
// row comes with an ACA twin, and the JZA one is a cancelled leftover (ADM's
// details call), while the callsigns and St. John's numbers say PAL. ACA is
// the marketing code on every Air Canada row and names nobody. These are
// ADM's codes for the Air Canada family only — carried as the row's _opEv
// field, never added to CALLSIGN_ICAO. The worker's OPEV_DESIGNATOR holds the
// same three (tests/operated-by-evidence.test.js).
const YUL_OPERATOR_CODES = { JZA: 'QK', PVL: 'PB', ROU: 'RV' };
function yulGroupKey(f) {
  return String(f.PublicDisplayFlightNumber || '').trim().toUpperCase() + '|'
    + String(f.AirportIataCode || '').toUpperCase() + '|'
    + (String(f.ArrivalOrDeparture || '').toUpperCase() === 'A' ? 'A' : 'D') + '|'
    + String(f.ScheduledTime || '');
}
// key → { op, src:'own', basis } for every flight whose only record names
// its operator.
function yulOperatorEvidence(rows) {
  const codes = Object.create(null);
  for (const f of (Array.isArray(rows) ? rows : [])) {
    if (!f || !f.PublicDisplayFlightNumber) continue;
    const k = yulGroupKey(f);
    const m = String(f.FlightId || '').match(/^[[A-Z]?\d{4}([A-Z]{3})\d/);
    (codes[k] = codes[k] || new Set()).add(m ? m[1] : '?');
  }
  const out = Object.create(null);
  for (const k of Object.keys(codes)) {
    if (codes[k].size !== 1) continue;
    const c = [...codes[k]][0];
    const op = c !== 'ACA' ? YUL_OPERATOR_CODES[c] : null;
    if (op && op !== yulAirlineIata(k.split('|')[0])) out[k] = { op, src: 'own', basis: 'YUL ' + c };
  }
  return out;
}
function yulToAdbFlight(f, ev) {
  if (!f || typeof f !== 'object') return null;
  const isDep = String(f.ArrivalOrDeparture || '').toUpperCase() !== 'A';
  const number = String(f.PublicDisplayFlightNumber || '').trim().toUpperCase();
  if (!number || !f.ScheduledTime) return null;
  const airline = { iata: yulAirlineIata(number) || null, icao: null, name: f.AirlineName || null };
  // ScheduledTime is Montréal-local ISO ("2026-08-04T07:30:00") — same
  // Eastern-zone math as Tampa/PANYNJ, so tpaTimeObj stamps the offset.
  const sched = tpaTimeObj(f.ScheduledTime);
  if (!sched) return null;
  // Revised: the feed keeps HH:mm strings — actual block time wins, then
  // the estimate (feed spells it "Formated"), then the generic updated
  // time. Rebuilt on the scheduled DATE; a shift of more than 12h in
  // either direction is read as a midnight crossing.
  let revised = null;
  const revHm = String(f.FormattedActualBlockTime || f.FormatedEstimatedBlockTime || f.FormattedUpdatedTime || '').trim();
  const schHm = String(f.FormattedScheduledTime || '').trim();
  if (/^\d{1,2}:\d{2}$/.test(revHm) && revHm !== schHm) {
    const day = String(f.ScheduledTime).slice(0, 10);
    const schMin = parseInt(schHm.slice(0, 2), 10) * 60 + parseInt(schHm.slice(-2), 10);
    const revMin = parseInt(revHm.split(':')[0], 10) * 60 + parseInt(revHm.split(':')[1], 10);
    let d = new Date(day + 'T00:00:00');
    if (revMin - schMin < -720) d.setDate(d.getDate() + 1);      // 23:50 → 00:20
    else if (revMin - schMin > 720) d.setDate(d.getDate() - 1);  // 00:10 → 23:40
    const dayAdj = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    revised = tpaTimeObj(dayAdj + 'T' + revHm.padStart(5, '0') + ':00');
  }
  // "Dubai Int **" — ADM marks some names with asterisks; strip them.
  const otherName = String(f.AirportNameTranslated || f.AirportName || '').replace(/\s*\*+\s*$/, '').trim();
  const other = { iata: String(f.AirportIataCode || '').toUpperCase() || null, icao: null, name: otherName || null };
  const home = { iata: 'YUL', icao: 'CYUL', name: 'Montréal-Trudeau' };
  // The worker enriches the baggage-hall window of arrivals with
  // Terminal_Belt__c from ADM's flight-details apex — a REAL carousel
  // number.
  const yulBelt = (!isDep && f.TerminalBelt != null && f.TerminalBelt !== '') ? String(f.TerminalBelt) : '';
  const homeSide = {
    airport: home,
    terminal: null,                                  // single-terminal airport
    gate: String(f.TerminalGate || '').trim() || null,
    ...(yulBelt ? { baggageBelt: yulBelt } : {}),
    scheduledTime: sched,
    ...(revised ? { revisedTime: revised } : {}),
    airline, quality: ['Live']
  };
  // v23233 — no fabricated far-side time: the feed only knows the local
  // movement clock, and echoing it painted every card "Arr == Dep".
  const otherSide = { airport: other, airline, quality: ['Live'] };
  const opEv = ev && ev[yulGroupKey(f)];
  return {
    number, callSign: null,
    status: yulStatus(f.OperationalStatusDescription),
    codeshareStatus: 'IsOperator', isCargo: false,
    ...(opEv ? { _opEv: opEv } : {}),
    departure: isDep ? homeSide : otherSide,
    arrival: isDep ? otherSide : homeSide,
    ...(f._st && typeof f._st === 'object' && !Array.isArray(f._st) ? { _st: f._st } : {}),
    ...(f._gt && typeof f._gt === 'object' && !Array.isArray(f._gt) ? { _gt: f._gt } : {})
  };
}

// ── YHU (Montréal Saint-Hubert / MET) — terminal JSON API ───────────────
// The fids-proxy /flights/yhu route flattens metmtl.com's flightsByDate
// into raw rows; this maps each into the ADB-native shape. The feed's
// status vocabulary: On time / Delayed / Delayed (Estimated) / Cancelled /
// Arrived (+ safety for departed/diverted phrasing). Arrivals carry REAL
// carousel numbers — they become baggage belts on the BIDS board.
function yhuStatus(s) {
  const t = String(s || '').trim().toLowerCase();
  if (t.includes('cancel')) return 'cancelled';
  if (t.includes('divert')) return 'diverted';
  if (t.includes('delay')) return 'delayed';
  if (t.includes('early')) return 'early';
  if (t.includes('depart')) return 'departed';
  if (t.includes('arriv')) return 'arrived';
  if (t.includes('land')) return 'landed';   // v24120 — see yqmStatus
  if (t.includes('board')) return 'boarding';
  return fidsNeutralWord(t);   // v23968 — the feed's own neutral word
}
function yhuToAdbFlight(f) {
  if (!f || typeof f !== 'object' || !f.flightId || !f.flightState) return null;
  const id = f.flightId, st = f.flightState, props = st.properties || {};
  const isDep = String(id.flightKind || '').toLowerCase() !== 'arrival';
  const alIata = String((id.airlineDesignator || {}).iata || '').toUpperCase();
  const number = (alIata + String(id.flightNumber || '')).trim();
  if (!number || !st.scheduledTime) return null;
  const airline = { iata: alIata || null, icao: String((id.airlineDesignator || {}).icao || '').toUpperCase() || null, name: null };
  // Saint-Hubert is Eastern like Tampa/PANYNJ/YUL — tpaTimeObj stamps the offset.
  const sched = tpaTimeObj(st.scheduledTime);
  if (!sched) return null;
  // mostConfidentTime is the airport's own pick of actual > estimate > sched.
  const mct = props.mostConfidentTime || props.actualTime || props.estimatedTime || null;
  const revised = (mct && mct !== st.scheduledTime) ? tpaTimeObj(mct) : null;
  // DEP: destination = last stop; ARR: origin = first stop (route.stops
  // lists the other end; multi-stop legs keep the flip data like YYZ).
  const stops = Array.isArray((st.route || {}).stops) ? st.route.stops : [];
  const otherR = isDep ? stops[stops.length - 1] : stops[0];
  const other = otherR
    ? { iata: String(otherR.iata || '').toUpperCase() || null, icao: String(otherR.icao || '').toUpperCase() || null, name: null }
    : { iata: null, icao: null, name: null };
  // v23962 — the airport's current name (Montréal-Métropolitain, MET);
  // Saint-Hubert is the old one.
  const home = { iata: 'YHU', icao: 'CYHU', name: 'Montréal Métropolitain' };
  const belt = (!isDep && props.carousel != null && props.carousel !== '') ? String(props.carousel) : '';
  const homeSide = {
    airport: home,
    terminal: null,
    // MET publishes no gate field. The proxy derives a stable stand for these
    // rows (see synthGateFor) and hands it back as `synthGate`, so the gate
    // screens have something to cycle; a real gate, if MET ever adds one,
    // would arrive as `gate` and is preferred here.
    gate: String(f.gate || f.synthGate || '').trim() || null,
    ...(belt ? { baggageBelt: belt } : {}),           // real belt on arrivals
    scheduledTime: sched,
    ...(revised ? { revisedTime: revised } : {}),
    airline, quality: ['Live']
  };
  // v23233 — no fabricated far-side time: the feed only knows the local
  // movement clock, and echoing it painted every card "Arr == Dep".
  const otherSide = { airport: other, airline, quality: ['Live'] };
  const out = {
    number, callSign: null,
    status: yhuStatus(props.status || props.remarkDescription),
    codeshareStatus: 'IsOperator', isCargo: false,
    departure: isDep ? homeSide : otherSide,
    arrival: isDep ? otherSide : homeSide,
    ...(f._st && typeof f._st === 'object' && !Array.isArray(f._st) ? { _st: f._st } : {}),
    ...(f._gt && typeof f._gt === 'object' && !Array.isArray(f._gt) ? { _gt: f._gt } : {})
  };
  if (stops.length > 1) {
    out._stops = stops.map(r => ({ iata: String((r && r.iata) || '').toUpperCase(), city: '' })).filter(x => x.iata);
  }
  return out;
}

// ── YTZ (Toronto Billy Bishop) — server-rendered board rows ─────────────
// The fids-proxy /flights/ytz route parses Billy Bishop's page into
// { day, date, time, flightNo, city, status, operatorLogo } rows. City
// names arrive with no IATA code, so the finite YTZ route map below
// supplies them; AC's bare "New York"/"Washington" stay honestly unmapped
// (city text still shows) rather than guessing the wrong field. The page
// lists codeshares as duplicate rows on the operator's logo — rows whose
// flight prefix disagrees with the logo airline are marketing dupes and
// are dropped, matching the board's withCodeshared=false posture.
const YTZ_CITY_IATA = {
  'boston, ma': 'BOS', 'chicago-midway, il': 'MDW', 'fredericton, nb': 'YFC',
  'halifax, ns': 'YHZ', 'moncton, nb': 'YQM', 'montréal-met, qc': 'YHU',
  'montreal-met, qc': 'YHU', 'montréal-trudeau, qc': 'YUL', 'montreal-trudeau, qc': 'YUL',
  'nashville, tn': 'BNA', 'new york-newark, nj': 'EWR', 'ottawa, on': 'YOW',
  'quebec city, qc': 'YQB', 'sault ste marie, on': 'YAM', 'thunder bay, on': 'YQT',
  'timmins, on': 'YTS', 'washington-dulles, va': 'IAD', 'windsor, on': 'YQG',
  'boston': 'BOS', 'montreal': 'YUL', 'ottawa': 'YOW', 'quebec city': 'YQB',
  'sudbury, on': 'YSB', 'north bay, on': 'YYB', 'mont-tremblant, qc': 'YTM',
  'stephenville, nl': 'YJT', 'st. john\'s, nl': 'YYT', 'charlottetown, pe': 'YYG', 'charlottetown, pei': 'YYG',
  'burlington, vt': 'BTV', 'myrtle beach, sc': 'MYR', 'orlando-melbourne, fl': 'MLB'
};
function ytzStatus(s) {
  const t = String(s || '').trim().toLowerCase();
  if (t.includes('cancel')) return 'cancelled';
  if (t.includes('divert')) return 'diverted';
  if (t.includes('delay') || t.includes('late')) return 'delayed';
  if (t.includes('early')) return 'early';
  if (t.includes('depart')) return 'departed';
  if (t.includes('arriv')) return 'arrived';
  if (t.includes('land')) return 'landed';   // v24120 — see yqmStatus
  if (t.includes('board')) return 'boarding';
  return fidsNeutralWord(t);   // v23968 — the feed's own neutral word
}
function ytzToAdbFlight(f) {
  if (!f || typeof f !== 'object') return null;
  const isDep = String(f.kind || 'dep') !== 'arr';
  const number = String(f.flightNo || '').trim().toUpperCase();
  if (!number || !/^\d{1,2}:\d{2}$/.test(String(f.time || '')) || !f.date) return null;
  const alIata = (number.match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?\d/) || [])[1] || '';
  // Marketing dupes: the row's logo names the OPERATOR; a row whose flight
  // prefix disagrees (TS7402 on the Porter logo) is a codeshare mirror.
  if (f.operatorLogo && alIata && f.operatorLogo !== alIata) return null;
  const airline = { iata: alIata || null, icao: null, name: f.operatorLogo === 'AC' ? 'Air Canada' : 'Porter' };
  // Billy Bishop is Eastern — same offset math as the other native feeds.
  const sched = tpaTimeObj(f.date + 'T' + String(f.time).padStart(5, '0') + ':00');
  if (!sched) return null;
  const cityKey = String(f.city || '').trim().toLowerCase();
  const other = {
    iata: YTZ_CITY_IATA[cityKey] || null, icao: null,
    name: String(f.city || '').replace(/,\s*[A-Z]{2}$/, '').trim() || null
  };
  const home = { iata: 'YTZ', icao: 'CYTZ', name: 'Toronto Billy Bishop' };
  // Gates ride in from the worker's AeroAPI enrichment when the key is
  // configured (Billy Bishop's own board has none; FlightAware carries them).
  const homeSide = { airport: home, terminal: null, gate: String(f.gate || '').trim() || null, scheduledTime: sched, airline, quality: ['Live'] };
  // v23233 — no fabricated far-side time: the feed only knows the local
  // movement clock, and echoing it painted every card "Arr == Dep".
  const otherSide = { airport: other, airline, quality: ['Live'] };
  return {
    number, callSign: null,
    status: ytzStatus(f.status),
    codeshareStatus: 'IsOperator', isCargo: false,
    departure: isDep ? homeSide : otherSide,
    arrival: isDep ? otherSide : homeSide,
    ...(f._st && typeof f._st === 'object' && !Array.isArray(f._st) ? { _st: f._st } : {}),
    ...(f._gt && typeof f._gt === 'object' && !Array.isArray(f._gt) ? { _gt: f._gt } : {})
  };
}
// v24071 — WHO FLIES A FLIGHT THAT A FEED LISTS UNDER SEVERAL NUMBERS. The
// Port Authority rule, measured against the New York boards (the PANYNJ block
// below says how), now one function for the two places that pick a flight's
// operator out of its codeshare rows: the New York feeds here, and the boards'
// own pass for every other feed (fids-core.js _fidsOneRowPerFlight, Sea-Tac's
// five rows for one Amsterdam departure).
//   `rows`   every row of the feed: who flies here, and how much, is counted
//            over all of them, never over one group;
//   `codeOf` a row's carrier, `numOf` its flight number as a number.
// pick(group): a number under 1000 is the operator (mainline international
// flights fly 1-999, marketing codeshares essentially never do); then the
// carrier with the most such numbers in the feed (mainline presence: raw row
// counts lie once codeshares inflate a marketing carrier), then the most rows,
// then the lowest number. beats(f, a) is the same without the first step, for
// comparing two groups' operators.
function fidsOperatorRanker(rows, codeOf, numOf) {
  var pres = Object.create(null), low = Object.create(null);
  (rows || []).forEach(function (f) {
    var c = codeOf(f);
    pres[c] = (pres[c] || 0) + 1;
    if (numOf(f) < 1000) low[c] = (low[c] || 0) + 1;
  });
  var presOf = function (f) { return pres[codeOf(f)] || 0; };
  var lowPresOf = function (f) { return low[codeOf(f)] || 0; };
  var beats = function (f, a) {
    var lf = lowPresOf(f), la = lowPresOf(a);
    if (lf !== la) return lf > la;
    var pf = presOf(f), pa = presOf(a);
    if (pf !== pa) return pf > pa;
    return numOf(f) < numOf(a);
  };
  var pick = function (b) {
    var mainline = b.filter(function (f) { return numOf(f) < 1000; });
    var cands = mainline.length ? mainline : b;
    return cands.reduce(function (a, f) { return beats(f, a) ? f : a; });
  };
  return { beats: beats, pick: pick, presOf: presOf, lowPresOf: lowPresOf };
}
try { if (typeof window !== 'undefined') window.fidsOperatorRanker = fidsOperatorRanker; } catch (e) {}
// ── PANYNJ (LGA / JFK / EWR) — Port Authority GraphQL boards ────────────
// All three NY-area airports share one platform; the fids-proxy worker's
// /flights/panynj route speaks its dialect (LZ-compressed GraphQL, no CORS)
// and returns raw rows. One mapper serves all three — only the home airport
// identity differs.
const PANYNJ_HOME = {
  LGA: { iata: 'LGA', icao: 'KLGA', name: 'New York LaGuardia' },
  JFK: { iata: 'JFK', icao: 'KJFK', name: 'New York JFK' },
  EWR: { iata: 'EWR', icao: 'KEWR', name: 'Newark Liberty' }
};
// Vocabulary counted off the live boards: "On Time", "Delayed", "Cancelled",
// "Departed", "Arrived", "En Route" (arrivals in the air), plus "Scheduled"
// and "Landed" in the client bundle's own strings.
function panynjStatus(s, isDep) {
  const t = String(s || '').trim().toLowerCase();
  if (t.includes('cancel')) return 'cancelled';
  if (t.includes('divert')) return 'diverted';
  if (t.includes('delay')) return 'delayed';
  if (t.includes('depart')) return 'departed';
  // The feed says "Arrived" on DEPARTURE rows too — meaning arrived at the
  // destination. On a departures board that flight has departed.
  if (t.includes('arriv') || t.includes('land')) return isDep ? 'departed' : (t.includes('arriv') ? 'arrived' : 'landed');   // v24120 — see yqmStatus
  if (t.includes('board') || t.includes('final')) return 'boarding';
  if (t.includes('route')) return 'enroute';
  return fidsNeutralWord(t);   // v23968 — the feed's own neutral word
}
// "2026-07-30" + "06:00 AM" → {local, utc} stamped with the Eastern offset
// for that date. tpaTimeObj already does the ET math — LGA/JFK/EWR live in
// the same zone as Tampa, so the 12h→24h parse is the only new work.
function panynjTimeObj(dateStr, time12) {
  const m = String(time12 || '').trim().match(/^(\d{1,2}):(\d{2})\s*([AP])\.?M\.?$/i);
  if (!m || !dateStr) return null;
  let h = parseInt(m[1], 10) % 12;
  if (/p/i.test(m[3])) h += 12;
  return tpaTimeObj(`${dateStr}T${String(h).padStart(2, '0')}:${m[2]}:00`);
}
function panynjToAdbFlight(f, direction, ap) {
  if (!f || typeof f !== 'object') return null;
  const isDep = direction === 'Departure';
  const code = String(f.airlineCode || '').trim().toUpperCase();
  const num = String(f.flightNumber == null ? '' : f.flightNumber).trim();
  const number = (code + num) || num;
  if (!number) return null;
  const sched = panynjTimeObj(f.dateScheduled, f.timeScheduled);
  if (!sched) return null;
  const revisedRaw = f.timeRevised
    ? panynjTimeObj(f.dateRevised || f.dateScheduled, f.timeRevised)
    : null;
  const revised = (revisedRaw && revisedRaw.local !== sched.local) ? revisedRaw : null;
  const airline = { iata: code || null, icao: null, name: f.airlineName || null };
  const home = PANYNJ_HOME[ap] || { iata: ap, icao: null, name: ap };
  const otherCode = String((isDep ? f.destinationAirportCode : f.originAirportCode) || '')
    .trim().toUpperCase() || null;
  // "Istanbul, Turkey (IST)" → the board shows the city; the chip shows the
  // code from `other.iata`, so the trailing parenthetical is pure noise.
  const otherName = String((isDep ? f.destinationName : f.originName) || '')
    .replace(/\s*\([A-Z]{3}\)\s*$/, '').trim() || null;
  const other = { iata: otherCode, icao: null, name: otherName };
  const homeSide = {
    airport: home,
    terminal: String(f.terminal || '').trim().toUpperCase() || null,   // LGA/EWR A/B/C, JFK 1/4/5/7/8
    gate: String(f.gate || '').trim().toUpperCase() || null,
    scheduledTime: sched,
    ...(revised ? { revisedTime: revised } : {}),
    airline, quality: ['Live']
  };
  // v23233 — no fabricated far-side time: the feed only knows the local
  // movement clock, and echoing it painted every card "Arr == Dep".
  const otherSide = { airport: other, airline, quality: ['Live'] };
  return {
    number, callSign: null,
    status: panynjStatus(f.status, isDep),
    codeshareStatus: 'IsOperator', isCargo: false,
    departure: isDep ? homeSide : otherSide,
    arrival: isDep ? otherSide : homeSide,
    ...(f._st && typeof f._st === 'object' && !Array.isArray(f._st) ? { _st: f._st } : {}),
    ...(f._gt && typeof f._gt === 'object' && !Array.isArray(f._gt) ? { _gt: f._gt } : {})
  };
}

// ── MIA (Miami International) — AirIT WebFIDS ──────────────────────────
// The worker's /miafids route reduces MIA's XML board to flat records; this
// maps one of them into the ADB-native shape the rest of the pipeline eats.
//
// TIME. Every record carries BOTH a local wall-clock string (stt/ett/att,
// no zone) and timeInMillis, which is the true UTC epoch of stt. Rather
// than look Miami's offset up per date the way the Tampa adapter has to, we
// recover it from the pair — timeInMillis minus stt-read-as-UTC IS the
// offset in force for that flight — then apply it to ett/att. Self-correcting
// across the DST boundary, with no timezone table to drift.
function miaTimeShape(localIso, offsetMs) {
  const m = String(localIso || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const Y = m[1], Mo = m[2], Da = m[3], H = m[4], Mi = m[5], S = m[6] || '00';
  const sign = offsetMs <= 0 ? '+' : '-';
  const absMin = Math.round(Math.abs(offsetMs) / 60000);
  const off = sign + String(Math.floor(absMin / 60)).padStart(2, '0') + ':' + String(absMin % 60).padStart(2, '0');
  const local = `${Y}-${Mo}-${Da} ${H}:${Mi}:${S}${off}`;
  let utc = local;
  try {
    utc = new Date(Date.parse(`${Y}-${Mo}-${Da}T${H}:${Mi}:${S}Z`) + offsetMs)
      .toISOString().slice(0, 19).replace('T', ' ') + '+00:00';
  } catch (e) {}
  return { local, utc };
}

// MIA's status vocabulary is small and, importantly, NOT what its own client
// assumes. That client switches on the first two characters, so 'De' catches
// both "Delayed" and "Departed" — and the live feed has 84 departures reading
// "Departed" and zero reading "Delayed", so MIA's own board is colouring every
// departed flight as delayed. We match the whole word instead.
//
// The real vocabulary, counted off the live board: "On Time", "Departed H:MMP",
// "Arrived H:MMP", "Now H:MMP", "Cancelled". There is no "Delayed" string at
// all — "Now" is how this feed spells a revised time, and on arrivals it can
// be EARLIER than scheduled (5 of 58 were), so "Now" alone cannot mean late.
// Delay is therefore decided from the clock, not the word.
const MIA_DELAY_MIN = 15;
function miaStatus(statusText, delayMin) {
  const t = String(statusText || '').trim().toLowerCase();
  if (t.startsWith('cancel')) return 'cancelled';
  if (t.startsWith('divert')) return 'diverted';
  if (t.startsWith('depart')) return 'departed';
  if (t.startsWith('arriv')) return 'arrived';
  if (t.startsWith('land')) return 'landed';   // v24120 — see yqmStatus
  if (t.startsWith('board')) return 'boarding';
  if (t.startsWith('delay')) return 'delayed';
  if (delayMin >= MIA_DELAY_MIN) return 'delayed';
  return fidsNeutralWord(t);   // v23968 — the feed's own neutral word
}

function miaToAdbFlight(f, direction) {
  if (!f || typeof f !== 'object') return null;
  const isDep = direction === 'Departure';
  const code = String(f.CXR || '').trim().toUpperCase();
  const trn = String(f.TRN || '').trim();
  const number = (code + trn) || trn;
  if (!number) return null;

  const ms = parseInt(f.timeInMillis, 10);
  const sttMs = Date.parse(String(f.stt || '') + 'Z');
  const offsetMs = (isFinite(ms) && isFinite(sttMs)) ? (ms - sttMs) : 0;

  const sched = miaTimeShape(f.stt, offsetMs);
  // att (actual) outranks ett (estimated) once the movement has happened.
  const revisedSrc = f.att || f.ett || '';
  const revised = (revisedSrc && revisedSrc !== f.stt) ? miaTimeShape(revisedSrc, offsetMs) : null;
  let delayMin = 0;
  if (revisedSrc && f.stt) {
    const d = Date.parse(revisedSrc + 'Z') - Date.parse(String(f.stt) + 'Z');
    if (isFinite(d)) delayMin = Math.round(d / 60000);
  }

  const airline = { iata: code || null, icao: null, name: f.airlineName || null };
  const home = { iata: 'MIA', icao: 'KMIA', name: 'Miami' };
  // MIA writes city names in caps with an airport qualifier after a dash
  // ("NEW YORK - JFK"). Strip the qualifier the way the Tampa ingest does,
  // then case it — every other feed on the board delivers title case, and a
  // row reading "ASHEVILLE" next to one reading "Toronto" shouts. Short
  // all-caps tokens that are airport/─code-like (JFK, LGA) keep their caps;
  // the usual small words stay lower unless they lead.
  let cityName = String(f.city || '').trim();
  if (typeof _cityFromStopLabel === 'function') cityName = _cityFromStopLabel(cityName);
  // MIA also tacks a state or country on after a comma — "AUSTIN, TX",
  // "DUBAI, AE", "COLUMBUS, OHIO". A board shows the city, and the IATA chip
  // beside it already disambiguates the two Barcelonas (BCN vs BLA), so the
  // qualifier is noise. Only stripped when what follows the comma is short
  // enough to BE a qualifier — a genuine comma in a city name survives.
  const _cm = cityName.match(/^(.+?),\s*([A-Za-z.\s]{2,8})$/);
  if (_cm) cityName = _cm[1].trim();
  if (cityName && cityName === cityName.toUpperCase()) {
    const SMALL = { OF: 1, THE: 1, AND: 1, DE: 1, DEL: 1, DA: 1, DI: 1, LA: 1, LE: 1, EL: 1 };
    cityName = cityName.split(/\s+/).map(function (w, i) {
      if (/^[A-Z]{3}$/.test(w) && i > 0 && !SMALL[w]) return w;      // JFK, LGA, MSY
      if (i > 0 && SMALL[w]) return w.toLowerCase();
      if (/^(ST|MT|FT)\.?$/.test(w)) return w.charAt(0) + w.slice(1).toLowerCase() + (w.endsWith('.') ? '' : '.');
      return w.charAt(0) + w.slice(1).toLowerCase();
    }).join(' ')
      // O'HARE → O'Hare, WINSTON-SALEM → Winston-Salem
      .replace(/([A-Za-z])(['’-])([a-z])/g, function (_, a, p, c) { return a + p + c.toUpperCase(); });
  }
  const other = { iata: String(f.CTY || '').trim().toUpperCase() || null, icao: null, name: cityName || null };

  const bags = String(f.bags || '').trim();
  const miaTerm = String(f.terminal || '').trim().toUpperCase();
  const homeSide = {
    airport: home,
    terminal: (miaTerm && miaTerm !== 'NO') ? miaTerm : null,
    gate: String(f.gate || '').trim().toUpperCase() || null,
    ...(!isDep && bags ? { baggageBelt: bags } : {}),
    scheduledTime: sched,
    ...(revised ? { revisedTime: revised } : {}),
    airline, quality: ['Live']
  };
  // v23233 — no fabricated far-side time: the feed only knows the local
  // movement clock, and echoing it painted every card "Arr == Dep".
  const otherSide = { airport: other, airline, quality: ['Live'] };

  const out = {
    number, callSign: null,
    status: miaStatus(f.status, delayMin),
    codeshareStatus: 'IsOperator', isCargo: false,
    departure: isDep ? homeSide : otherSide,
    arrival: isDep ? otherSide : homeSide,
    ...(f._st && typeof f._st === 'object' && !Array.isArray(f._st) ? { _st: f._st } : {})
  };
  // Miami's terminals are its concourse letters (D to J). NO is its word for
  // a flight in no public terminal: it is never a terminal to print (the
  // belt screens made a belt "NO-CE" of it), and it is what fidsRowOffBoard
  // reads to keep the row off when the flight has no gate either.
  if (miaTerm === 'NO') out._noPublicTerminal = true;
  // The feed hands us the airframe outright — no AeroDataBox enrichment pass
  // needed here, unlike MCO. This is what drives the gate screen's aircraft
  // illustration and the tail number.
  if (f.TYP) out.aircraft = { model: String(f.TYP).trim() };
  if (f.REG) out.reg = String(f.REG).trim().toUpperCase();
  return out;
}

// ── A ROW NO PASSENGER LOOKS FOR, BY WHAT THE ROW ITSELF SAYS ──────────────
// The standing rule (2026-11-13): a flight a passenger can be on prints its
// airline by name; a flight no passenger looks for (cargo, courier, private,
// positioning) is on no screen. The code list and the name words of
// fids-core.js (FILTER_OUT, _NON_PASSENGER_PATTERNS) take an operator off
// whole. They cannot take off ONE flight of an airline that also carries
// passengers, and that is what stood on the Miami boards of 2026-11-18,
// beside the Cuba and Haiti charters of the same two airlines, which have
// gates, concourses and belts and which passengers do fly:
//   - BBQ 2211A, an arrival "from Miami" at Miami, at gate F21: the 06:00 to
//     Santa Clara, come back;
//   - G6 6175, in from Maracay and out to Alexandria, Louisiana, which Miami
//     itself files under terminal "NO" and gives no gate.
//
// So this reads the row, and only what the row itself says (for one kind,
// 'callsign' with a single letter, what the list around it says too). It is
// ONE function, in the one data layer every board page and the phone app
// load: mapADB (fids-core.js), adbToCard (app.html) and the live list of the
// Studio player (studio-data.js) all ask it, so a row this rule takes off is
// off every screen. tests/rows-off-board.test.js holds it.
//
// fidsRowOffBoard answers a short word for the reason, or '' (the row stays):
//   'cargo'        the feed marks the row as cargo (isCargo).
//   'home'         the other airport IS this airport: an aeroplane that came
//                  back or was moved across the field, not a flight from
//                  somewhere (Denver, Ottawa and Saskatoon list them too).
//                  A flight that turned back keeps its departure row, which
//                  is where its passengers look.
//   'nowhere'      the airport gives the other end no code and no name (or
//                  the word Unknown). The boards have always kept such a row
//                  off, because a row cannot print where it goes; the phone
//                  app listed it with an empty city (Denver: Contour LF 6354
//                  with no gate either; United 1395 at gate B41. Philadelphia:
//                  American 2338 at gate C24). The rule is here now so both
//                  ask the same one. Ten of the twelve rows of 2026-11-18 are
//                  United and American flights at a gate: what is missing is
//                  the destination in the feed of the airport, and until a
//                  source gives it neither screen can print them.
//   'no-terminal'  the airport marks the flight as in no public terminal and
//                  gives it no gate. The mark is the airport's own word, read
//                  by that airport's adapter into _noPublicTerminal (Miami
//                  writes NO in the terminal field: three records in all
//                  that was ever recorded, none of them with a gate, while
//                  a cancelled flight keeps its concourse letter).
//   'tail'         the flight number is an aircraft registration: private
//                  and business aviation flies under its tail number.
//   'callsign'     the number has letters after its digits AND the airport
//                  gives the row no terminal, no gate and no belt. Two
//                  letters or more is a radio callsign, which no passenger
//                  holds: Chicago lists BA2PD from London and IB3GA from
//                  Madrid beside the scheduled flights themselves. One letter
//                  is an operational suffix that passenger flights do carry
//                  (Toronto: AC91Z from Buenos Aires at gate E80, belt 6), so
//                  a row with one letter leaves only as a SECOND LISTING: at
//                  an airport whose own feed places every public flight
//                  (FIDS_PLACED_FEEDS), when the list it came in holds the
//                  flight itself beside it (fidsSecondListing, below, where
//                  the rows it was measured on are written). A suffix and no
//                  place alone is not evidence: Chicago AA179Q to Santa Ana
//                  and Charlotte AA473Q to Dulles are, as far as the lists
//                  show, the evening flights 1179 and 1473 of the day before
//                  flown the next morning, and that row is the only one the
//                  flight has. A caller that hands over no list takes no
//                  one-letter row off.
//   'unnamed'      nobody names the airline of the row, neither the tables of
//                  the screen nor the airport (the caller says so: named ===
//                  false), AND the airport gives the row no terminal, no gate
//                  and no belt. A bare code is never printed, and a row with
//                  no name and no place is not one a passenger can use:
//                  Philadelphia lists XA 5903 from Las Vegas that way. With a
//                  gate the row stays, and the tests ask for its name.
//
// WHEN THE ROW DOES NOT SAY, THE ROW STAYS. What was looked at on the live
// lists of 2026-11-18 (56 airports, 40,893 rows) and is NOT evidence:
//   - a missing gate alone (87% of Dublin, 67% of Heathrow, every Sydney row;
//     ordinary flights at Denver, Houston, Philadelphia);
//   - a missing terminal, gate and belt alone, even at Chicago: Avelo XP 421
//     and 422 (New Haven) and Arajet DM 5480 (Punta Cana) are scheduled
//     flights that Chicago lists with none of the three a day and a half
//     ahead, next to the freighters it lists the same way;
//   - a terminal placeholder ('0' at Newark and JFK, '?' at Las Vegas), which
//     sits on EgyptAir, Arajet and Contour flights;
//   - a letter after the number alone (AC91Z above), or with no place and
//     no flight beside it (AA179Q and AA473Q above; SkyWest OO285R from
//     Cleveland and OO225X to Evansville, which nothing on the list explains);
//   - a number range (Sun Country 3xxx, Delta 97xx): not in the row.
// A public charter with a gate or a belt stays, by name.
var FIDS_PLACED_FEEDS = {
  ORD: 1,   // 5,301 rows: every public flight has its terminal from the schedule (or the gate word INTL)
  CLT: 1    // 2,158 rows: two without a gate, AA473Q (a flight filed again under a letter) and a cancelled charter
};
// A terminal, gate or belt as the feed wrote it, or '' when the feed wrote
// its word for nothing ('-', '0', '?', 'None', 'TBA').
function fidsPlaceWord(v) {
  var s = String(v == null ? '' : v).trim();
  return /^(?:0+|\?+|-+|—+|none|null|undefined|n\/?a|tba|tbd)?$/i.test(s) ? '' : s;
}
// No terminal, no gate and (an arrival) no belt on the leg at this airport.
function fidsRowUnplaced(f, mode) {
  if (!f || typeof f !== 'object') return false;
  var here = (mode === 'dep' ? f.departure : f.arrival) || {};
  if (fidsPlaceWord(here.terminal) || fidsPlaceWord(here.gate)) return false;
  return mode === 'dep' || !fidsPlaceWord((f.arrival || {}).baggageBelt);
}
// A flight number that is an aircraft registration. Only the shapes no
// flight number can take: the registration the row itself carries, a
// hyphenated mark (C-GABC, VH-ABC), a Canadian mark written solid (CGABC),
// and a United States mark that ends in two letters (N966AD). N5332 is NOT
// one: N5 is Nolinor and 332 its flight.
function fidsNumberIsTail(num, reg) {
  var n = String(num == null ? '' : num).toUpperCase().replace(/\s+/g, '');
  if (!n) return false;
  var r = String(reg == null ? '' : reg).toUpperCase().replace(/[\s-]+/g, '');
  if (r.length >= 4 && n.replace(/-/g, '') === r) return true;
  return /^[A-Z0-9]{1,2}-[A-Z]{3,4}$/.test(n) || /^C[FGI][A-Z]{3}$/.test(n) || /^N[1-9]\d{0,2}[A-Z]{2}$/.test(n);
}
// The time of a row at this airport, in milliseconds (its scheduled time:
// the universal one, else the local one as written), or NaN.
function fidsRowTimeMs(f, mode) {
  var st = (((mode === 'dep' ? f.departure : f.arrival) || {}).scheduledTime) || {};
  var s = String(st.utc || st.local || '').trim();
  return s ? Date.parse(s.replace(' ', 'T')) : NaN;
}
// A ROW WITH ONE LETTER AFTER ITS NUMBER AND NO PLACE IS A SECOND LISTING OF
// A FLIGHT THE LIST ALREADY HOLDS. Chicago lists an inbound flight twice: once
// by its flight number, at its scheduled time, with its terminal, and once by
// the callsign its crew files, at the time it is expected, with no place.
// Measured on the arrivals of 2026-11-18 (minutes between the two rows):
//   AA764P  Houston    11:21   beside AA764  12:00, terminal 3, gate L2A (39)
//   TK67C   Istanbul   09:23   beside TK185  10:00, terminal 5         (37)
//   EY93C   Abu Dhabi  06:36   beside EY9    07:35, terminal 5         (59)
//   OS1R    Vienna     13:17   beside OS45   14:00, terminal 5         (43)
//   QR20V   Doha       13:06   beside QR725  14:30, terminal 5         (84)
// So the row leaves when the list holds a flight of the same airline, to or
// from the same airport, under a plain number, with a terminal, a gate or a
// belt, not cancelled, within 90 minutes of it. (A row that only sells the
// seats of another airline's flight is not that flight: a codeshare row is
// never the flight beside it.)
// It STAYS, whatever stands beside it, when its three digits are the end of
// a four-digit number of that airline on that route anywhere on the list: a
// callsign has room for three digits and a letter, so a flight held overnight
// and flown the next day is filed again that way (AA179Q is AA1179 to Santa
// Ana, AA473Q is AA1473 to Dulles), and that row is the only one the delayed
// flight has. AA2285 to Santa Ana leaves Chicago 55 minutes after AA179Q:
// the time alone does not tell the two cases apart, the number does.
// With no list, or a row whose time cannot be read, the answer is no.
var FIDS_SECOND_LISTING_MS = 90 * 60000;
function fidsSecondListing(f, mode, list) {
  if (!f || typeof f !== 'object' || !Array.isArray(list)) return false;
  var shape = /^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])(\d{1,4})([A-Z]*)$/;
  var norm = function (v) { return String(v == null ? '' : v).toUpperCase().replace(/\s+/g, ''); };
  var farOf = function (g) {
    var a = (((mode === 'dep' ? g.arrival : g.departure) || {}).airport) || {};
    return norm(a.iata) || norm(a.icao);
  };
  var m = norm(f.number).match(shape);
  if (!m || m[3].length !== 1) return false;
  var far = farOf(f), t = fidsRowTimeMs(f, mode);
  if (!far || !isFinite(t)) return false;
  var beside = false;
  for (var i = 0; i < list.length; i++) {
    var g = list[i];
    if (!g || g === f || typeof g !== 'object') continue;
    var gm = norm(g.number).match(shape);
    if (!gm || gm[3] || gm[1] !== m[1] || farOf(g) !== far) continue;
    // the same flight under its whole number, on any day of the list: filed again, it stays
    if (m[2].length === 3 && gm[2].length === 4 && gm[2].slice(1) === m[2]) return false;
    if (beside || fidsRowUnplaced(g, mode)) continue;
    if (/^cancel/i.test(String(g.status || '').replace(/[\s_-]+/g, ''))) continue;
    if (String(g.codeshareStatus || '').toLowerCase() === 'iscodeshared') continue;
    var gt = fidsRowTimeMs(g, mode);
    if (isFinite(gt) && Math.abs(gt - t) <= FIDS_SECOND_LISTING_MS) beside = true;
  }
  return beside;
}
// f: the row; mode: 'dep' or 'arr'; home: the airport of the screen, for a
// row that does not carry it; named: false when nobody names the airline of
// the row (the caller knows its own tables); list: the list the row came in,
// as the airport sent it (read only for a second listing).
function fidsRowOffBoard(f, mode, home, named, list) {
  if (!f || typeof f !== 'object') return '';
  var isDep = mode === 'dep';
  var here = (isDep ? f.departure : f.arrival) || {};
  var far = (isDep ? f.arrival : f.departure) || {};
  var up = function (v) { return String(v == null ? '' : v).trim().toUpperCase(); };
  if (f.isCargo === true) return 'cargo';
  // the other airport is this airport
  var hAp = here.airport || {}, fAp = far.airport || {};
  var homeIata = up(hAp.iata), farIata = up(fAp.iata);
  if (!/^[A-Z0-9]{3}$/.test(homeIata)) { homeIata = up(home); if (!/^[A-Z0-9]{3}$/.test(homeIata)) homeIata = ''; }
  if (homeIata && farIata === homeIata) return 'home';
  var homeIcao = up(hAp.icao), farIcao = up(fAp.icao);
  if (!farIata && /^[A-Z]{4}$/.test(farIcao) && farIcao === homeIcao) return 'home';
  // the other end has no code and no name (the fields the board reads for it)
  var farCode = up(fAp.iata || (fAp.icao ? String(fAp.icao).slice(1) : ''));
  var farName = String(fAp.name || fAp.municipalityName || '').trim();
  if (!farCode && (!farName || /^unknown$/i.test(farName))) return 'nowhere';
  // the airport's own mark for a flight in no public terminal, and no gate
  if (f._noPublicTerminal === true && !fidsPlaceWord(here.gate)) return 'no-terminal';
  // the flight number
  var num = up(f.number).replace(/\s+/g, '');
  if (fidsNumberIsTail(num, f.reg || (f.aircraft && (f.aircraft.reg || f.aircraft.registration)))) return 'tail';
  var m = num.match(/^(?:[A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])\d{1,4}([A-Z]+)$/);
  if (m && fidsRowUnplaced(f, mode) && (m[1].length >= 2 || (FIDS_PLACED_FEEDS[homeIata] && fidsSecondListing(f, mode, list)))) return 'callsign';
  // an airline nobody names, at no place
  if (named === false && fidsRowUnplaced(f, mode)) return 'unnamed';
  return '';
}

// v23996 — every board's fetch goes through _feedSettle: a failed feed shows
// its last good list (marked stale) or nothing (unavailable), never an empty
// list that reads as a quiet hour. A failure no longer throws out of here.
async function adbFetch(iata, direction) {
  const dir = _feedDirOf(direction);
  delete _feedCallNote[iata + '|' + dir];
  let out = null, err = null;
  try { out = await _adbFetchRaw(iata, direction); } catch (e) { err = e; }
  return _feedSettle(iata, direction, out, err);
}
async function _adbFetchRaw(iata, direction) {
  // v24295 - ONE STATUS AT THE OWN LISTS. The worker stamps the rows of the
  // own routes below (Toronto, Montreal-Trudeau, Saint-Hubert, Billy Bishop,
  // LaGuardia, JFK, Newark and Miami) with token-for-token copies of their
  // adapters, and reads each list exactly as these branches build it, the
  // filter, the operator pick and the direction word included
  // (workers/fids-proxy.js OWN_ROUTE_VIEWS). A change to how a branch builds
  // its list is a change there, in the same commit: the test of that is
  // tests/own-route-status.test.js. Each adapter passes the stamp on (_st);
  // the screens print it when it fits the row, else use their own rules.
  // ── MIA: Miami's own WebFIDS board via our worker ───────────────────
  // Same-origin (/miafids), so no CORS and no third-party dependency at
  // display time. The worker caches, so screens polling together cost MIA
  // one request. Carries real gate + terminal + aircraft type + tail.
  // v23996 — a /miafids failure (a 502, never an empty list) falls through to
  // Miami's registry feed on the window URL below, which is the guarded path:
  // its last good list, or "unavailable", is what the board then shows.
  if (iata === 'MIA') {
    const wantDep = direction === 'Departure';
    const miaUrl = '/miafids?direction=' + (wantDep ? 'dep' : 'arr');
    try {
      const r = await fetch(miaUrl, { headers: { 'Accept': 'application/json' } });
      if (r.ok) {
        const j = await r.json();
        const rows = Array.isArray(j && j.list) ? j.list : [];
        const list = rows.map(f => miaToAdbFlight(f, direction)).filter(Boolean);
        console.log(`[FIDS] MIA WebFIDS ${direction}: ${list.length} flights`);
        if (list.length) return wantDep ? { departures: list } : { arrivals: list };
        console.warn('[FIDS] MIA feed empty — falling back to ADB scrape');
      } else {
        console.warn(`[FIDS] MIA feed HTTP ${r.status} — falling back to ADB scrape`);
      }
    } catch (e) {
      console.warn(`[FIDS] MIA feed: ${e.message} — falling back to ADB scrape`);
    }
  }
  // ── YYZ: Toronto Pearson's own feed via the worker proxy ────────────
  // Toronto's feed sends no CORS header, so the browser can't read it
  // directly ("Failed to fetch"). The fids-proxy worker fetches it
  // server-side (today + tomorrow merged) and returns { list:[...] } with
  // CORS, which we map here with yyzToAdbFlight().
  // v23996 — AND IT ENDS HERE. The window URL below has nothing for Toronto
  // (no registry feed: an empty 200, "none-nonroster"), so falling through to
  // it turned every failure into "no flights". A failure throws, and
  // adbFetch() shows the last good list or says the data is unavailable; a
  // valid empty answer is returned as one.
  if (iata === 'YYZ') {
    const wantDep = direction === 'Departure';
    const dir = wantDep ? 'dep' : 'arr';
    const yyzUrl = `https://fids-proxy.n-leblanc1984.workers.dev/flights/yyz?direction=${dir}`;
    const r = await fetch(yyzUrl, { headers: { 'Accept': 'application/json' } });
    if (!r.ok) {
      const _b = await r.text().catch(() => '');
      let _j = null; try { _j = JSON.parse(_b); } catch (e) {}
      _feedNote('YYZ', dir, r, _j);
      console.warn(`[FIDS] YYZ proxy HTTP ${r.status} — ${_b.slice(0, 200)}`);
      throw _feedDownError('YYZ', _j);
    }
    const j = await r.json();
    _feedNote('YYZ', dir, r, j);
    const rows = Array.isArray(j && j.list) ? j.list : [];
    const list = rows
      .filter(f => (String(f.type || '').toUpperCase() === 'DEP') === wantDep)
      .map(yyzToAdbFlight).filter(Boolean);
    console.log(`[FIDS] YYZ feed ${direction}: ${list.length} flights`);
    return wantDep ? { departures: list } : { arrivals: list };
  }
  // ── YUL: Montréal-Trudeau's ADM apex feed via the worker proxy ──────
  // ADM's Salesforce endpoint has no CORS and a WAF that rejects browser
  // fingerprints; the fids-proxy /flights/yul route calls it server-side
  // and returns { list:[...] } mapped here with yulToAdbFlight().
  if (iata === 'YUL') {
    const wantDep = direction === 'Departure';
    const dir = wantDep ? 'dep' : 'arr';
    const yulUrl = `https://fids-proxy.n-leblanc1984.workers.dev/flights/yul?direction=${dir}`;
    // v23996 — no window fallback exists for Montréal either (see YYZ).
    const r = await fetch(yulUrl, { headers: { 'Accept': 'application/json' } });
    if (!r.ok) {
      const _b = await r.text().catch(() => '');
      let _j = null; try { _j = JSON.parse(_b); } catch (e) {}
      _feedNote('YUL', dir, r, _j);
      console.warn(`[FIDS] YUL proxy HTTP ${r.status} — ${_b.slice(0, 200)}`);
      throw _feedDownError('YUL', _j);
    }
    const j = await r.json();
    _feedNote('YUL', dir, r, j);
    const rows = Array.isArray(j && j.list) ? j.list : [];
    const opEv = yulOperatorEvidence(rows);
    const list = rows
      .filter(f => (String(f.ArrivalOrDeparture || '').toUpperCase() !== 'A') === wantDep)
      .map(f => yulToAdbFlight(f, opEv)).filter(Boolean);
    console.log(`[FIDS] YUL feed ${direction}: ${list.length} flights`);
    return wantDep ? { departures: list } : { arrivals: list };
  }
  // ── YHU: Saint-Hubert's MET terminal API via the worker proxy ───────
  // Clean JSON upstream but no CORS; /flights/yhu flattens flightsByDate
  // server-side and rows map here with yhuToAdbFlight(). Real carousel
  // numbers ride along on arrivals.
  if (iata === 'YHU') {
    const wantDep = direction === 'Departure';
    const dir = wantDep ? 'dep' : 'arr';
    const yhuUrl = `https://fids-proxy.n-leblanc1984.workers.dev/flights/yhu?direction=${dir}`;
    // v23996 — no window fallback exists for Saint-Hubert (see YYZ).
    const r = await fetch(yhuUrl, { headers: { 'Accept': 'application/json' } });
    if (!r.ok) {
      const _b = await r.text().catch(() => '');
      let _j = null; try { _j = JSON.parse(_b); } catch (e) {}
      _feedNote('YHU', dir, r, _j);
      console.warn(`[FIDS] YHU proxy HTTP ${r.status} — ${_b.slice(0, 200)}`);
      throw _feedDownError('YHU', _j);
    }
    const j = await r.json();
    _feedNote('YHU', dir, r, j);
    const rows = Array.isArray(j && j.list) ? j.list : [];
    const list = rows
      .filter(f => (String(((f || {}).flightId || {}).flightKind || '').toLowerCase() !== 'arrival') === wantDep)
      .map(yhuToAdbFlight).filter(Boolean);
    console.log(`[FIDS] YHU feed ${direction}: ${list.length} flights`);
    return wantDep ? { departures: list } : { arrivals: list };
  }
  // ── YTZ: Billy Bishop's server-rendered board via the worker proxy ──
  // No JSON API upstream; /flights/ytz parses the page rows server-side
  // and they map here with ytzToAdbFlight() (codeshare mirrors dropped).
  if (iata === 'YTZ') {
    const wantDep = direction === 'Departure';
    const dir = wantDep ? 'dep' : 'arr';
    const ytzUrl = `https://fids-proxy.n-leblanc1984.workers.dev/flights/ytz?direction=${dir}`;
    // v23996 — no window fallback exists for Billy Bishop (see YYZ).
    const r = await fetch(ytzUrl, { headers: { 'Accept': 'application/json' } });
    if (!r.ok) {
      const _b = await r.text().catch(() => '');
      let _j = null; try { _j = JSON.parse(_b); } catch (e) {}
      _feedNote('YTZ', dir, r, _j);
      console.warn(`[FIDS] YTZ proxy HTTP ${r.status} — ${_b.slice(0, 200)}`);
      throw _feedDownError('YTZ', _j);
    }
    const j = await r.json();
    _feedNote('YTZ', dir, r, j);
    const rows = Array.isArray(j && j.list) ? j.list : [];
    const list = rows.map(ytzToAdbFlight).filter(Boolean);
    console.log(`[FIDS] YTZ feed ${direction}: ${list.length} flights`);
    return wantDep ? { departures: list } : { arrivals: list };
  }
  // ── LGA / JFK / EWR: Port Authority boards via the worker proxy ─────
  // Their GraphQL API sends no CORS header and wants an LZ-compressed
  // body, so the fids-proxy worker translates; the browser reads plain
  // { list:[...] } and maps rows with panynjToAdbFlight().
  if (iata === 'LGA' || iata === 'JFK' || iata === 'EWR') {
    const wantDep = direction === 'Departure';
    const dir = wantDep ? 'dep' : 'arr';
    const pjUrl = `https://fids-proxy.n-leblanc1984.workers.dev/flights/panynj?ap=${iata}&direction=${dir}`;
    // v23996 — LaGuardia and Newark have no window fallback (see YYZ): a
    // failure there throws. JFK still falls through to its registry feed.
    let _pjDown = null;
    try {
      const r = await fetch(pjUrl, { headers: { 'Accept': 'application/json' } });
      if (r.ok) {
        const j = await r.json();
        _feedNote(iata, dir, r, j);
        const rows = Array.isArray(j && j.list) ? j.list : [];
        // The feed lists EVERY codeshare as its own row (a JFK Wednesday
        // measured 2,646 departure rows). Physically-same movements share
        // time + other airport (+ gate, when two real flights leave for the
        // same city in the same minute). Picking the OPERATOR out of each
        // bucket needs two signals together, measured against live data:
        //   • number range — marketing codeshares mostly ride 3000–9999,
        //     but not always (Volaris "Y4 2606" on Frontier metal), and
        //     real operators also fly 3000+ (that same Frontier is F9 3423);
        //   • operating presence — a real operator has dozens-to-hundreds
        //     of rows at its airport, a pure-codeshare carrier a handful
        //     (British Airways "flies" LGA five times on paper, zero in
        //     metal — LGA has no transatlantic service at all).
        // Rule: rows with number <3000 AND carrier presence ≥2 are the
        // operator candidates (falling back to the whole bucket when none
        // qualify); among candidates the carrier with the biggest presence
        // wins, lowest number breaking ties. This resolves every observed
        // case, including keeping Aeroméxico's REAL JFK flights while
        // dropping its 30 Delta-metal codeshare rows.
        const _numOf = (f) => parseInt(f.flightNumber, 10) || 1e9;
        // MAINLINE presence (rows numbered <1000) is the honest signal:
        // raw row counts lie once codeshares inflate a marketing carrier
        // past the operator (Qatar's 205 paper rows at JFK vs JetBlue's
        // real fleet), while number ranges alone hand regional metal (AA
        // Eagle 4479, UA Express 3656) to low-numbered codeshares (BA
        // "1916", Avianca "2137"). Chain: mainline presence → raw presence
        // → lowest number. One exclusion: a bucket containing a sub-1000
        // flight drops its 7000+ rows first, so Aeroméxico 405 beats the
        // Delta 8xxx riding on it despite Delta's fleet size.
        // v24071 — the rule is fidsOperatorRanker (above), shared with the
        // boards' codeshare pass for the other feeds; the same counts, the
        // same order. A sub-1000 number in the bucket IS the operator:
        // mainline international flights fly 1–999 (QR 706, VS 4, AM 405,
        // BA 112) and marketing codeshares essentially never do — without
        // this, JetBlue's codeshare "B6 6595" on Qatar's own Doha departure
        // outweighs QR 706 on fleet size alone.
        const _rank = fidsOperatorRanker(rows, (f) => String(f.airlineCode || '').toUpperCase(), _numOf);
        const _lowPresOf = _rank.lowPresOf;
        const _beats = _rank.beats;
        const _pickOperator = _rank.pick;
        const buckets = {};
        for (const f of rows) {
          const k = [f.dateScheduled, f.timeScheduled,
            (wantDep ? f.destinationAirportCode : f.originAirportCode) || ''].join('|');
          (buckets[k] = buckets[k] || []).push(f);
        }
        const keep = [];
        for (const k in buckets) {
          const b = buckets[k];
          const byGate = {};
          const gateless = [];
          for (const f of b) {
            const g = String(f.gate || '').trim();
            if (g) (byGate[g] = byGate[g] || []).push(f);
            else gateless.push(f);
          }
          const gates = Object.keys(byGate);
          if (!gates.length) {
            keep.push(_pickOperator(b));
            continue;
          }
          // gateless rows (codeshares often omit the gate) join the subgroup
          // whose operator candidate is strongest
          if (gateless.length) {
            let best = gates[0];
            for (const g of gates) {
              if (_beats(_pickOperator(byGate[g]), _pickOperator(byGate[best]))) best = g;
            }
            byGate[best].push(...gateless);
          }
          for (const g of gates) keep.push(_pickOperator(byGate[g]));
        }
        // Second pass: codeshare rows sometimes carry a DIFFERENT scheduled
        // time than the operator's row (Air France "2102" at 1:45 for a
        // Delta 1:59 departure; Qatar's 200 JetBlue-metal rows at JFK), so
        // they never share a bucket and survive pass one. Physics closes
        // the gap: two flights cannot leave the SAME GATE for the SAME CITY
        // within 30 minutes — rows that do are one movement, and presence
        // picks the operator again. Gateless strays get the same ±30 min
        // same-destination test, dropped only against a carrier with 5x
        // their presence (so a real flight never loses to a peer).
        const _minsOf = (f) => {
          const m = String(f.timeScheduled || '').match(/^(\d{1,2}):(\d{2})\s*([AP])M$/i);
          if (!m) return null;
          return ((parseInt(m[1], 10) % 12) + (/p/i.test(m[3]) ? 12 : 0)) * 60 + parseInt(m[2], 10);
        };
        const _otherOf = (f) => (wantDep ? f.destinationAirportCode : f.originAirportCode) || '';
        const kept = [];
        for (const f of keep) {
          const fm = _minsOf(f), fg = String(f.gate || '').trim();
          let winner = true;
          for (const g of keep) {
            if (g === f || _otherOf(g) !== _otherOf(f)) continue;
            const gm = _minsOf(g);
            if (fm == null || gm == null || Math.abs(fm - gm) > 30) continue;
            const gg = String(g.gate || '').trim();
            const sameGate = fg && gg && fg === gg;
            // Gateless drop needs BOTH a crushing presence gap AND a
            // codeshare-range number (≥2000): unassigned-gate rows are also
            // what real international mainline flights look like hours out
            // (VS 4 to Heathrow, QR 706 to Doha), and those must never lose
            // to a bigger carrier that happens to fly the same city.
            const crushed = _numOf(f) >= 2000
              && Math.max(_lowPresOf(g), 1) >= Math.max(_lowPresOf(f), 1) * 5;
            if ((sameGate || (!fg && crushed)) && _beats(g, f)) {
              winner = false;
              break;
            }
          }
          if (winner) kept.push(f);
        }
        const list = kept.map(f => panynjToAdbFlight(f, direction, iata)).filter(Boolean);
        console.log(`[FIDS] ${iata} PANYNJ feed ${direction}: ${list.length} flights (${rows.length} raw rows)`);
        if (list.length || iata !== 'JFK') return wantDep ? { departures: list } : { arrivals: list };
        console.warn(`[FIDS] ${iata} PANYNJ feed empty — falling back to ADB scrape`);
      } else {
        const _b = await r.text().catch(() => '');
        let _j = null; try { _j = JSON.parse(_b); } catch (e) {}
        _feedNote(iata, dir, r, _j);
        console.warn(`[FIDS] ${iata} PANYNJ proxy HTTP ${r.status} — ${_b.slice(0, 200)}`);
        _pjDown = _feedDownError(iata, _j);
      }
    } catch (e) {
      console.warn(`[FIDS] ${iata} PANYNJ feed: ${e.message}`);
      _pjDown = e;
    }
    if (_pjDown && iata !== 'JFK') throw _pjDown;
    if (_pjDown) delete _feedCallNote[iata + '|' + dir];   // JFK: the registry answers next
  }
  // ── TPA: Tampa's own flight-status feed instead of AeroDataBox ──────
  // v23996 — Tampa is the one feed every screen fetches itself, straight from
  // the browser, so the worker never sees it: it gets the board's own half of
  // the protection (a failure throws, adbFetch() shows this screen's last
  // good list for 180 minutes or says the data is unavailable) but no shared
  // copy, no feed health and no automatic dock. Moving it behind the worker
  // needs Cloudflare's egress to Tampa's Acquia host checked first.
  if (iata === 'TPA') {
    const wantDep = direction === 'Departure';
    // Tampa's Acquia edge caches this endpoint hard, keyed on the `cache=`
    // query token. Their own site rotates that token every visit so it always
    // gets a fresh origin response; a fixed token replays a days-old snapshot
    // (we saw the feed stuck ~9 days stale). Generate a novel token per fetch
    // — a cache MISS forces Acquia to regenerate from live data.
    const _cb = Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
    const url = 'https://tampaairportwebprod.prod.acquia-sites.com/api/flight-status?cache=' + _cb;
    try {
      const r = await fetch(url, { cache: 'no-store', headers: { 'Accept': 'application/json' } });
      if (r.ok) {
        const j = await r.json();
        const rows = Array.isArray(j && j.data) ? j.data : (Array.isArray(j) ? j : []);
        const list = rows
          .filter(f => (String(f.adi || '').toUpperCase() === 'D') === wantDep)
          .map(tpaToAdbFlight).filter(Boolean);
        console.log(`[FIDS] TPA feed ${direction}: ${list.length} flights`);
        if (list.length) {
          // Same webhook aircraft merge as Moncton — no-ops until a KTPA
          // Flight-Alert subscription feeds the cache.
          try { await _yqmCacheAircraftMerge(list, direction, 'KTPA'); } catch (e2) {} // i18n-ok: code
          return wantDep ? { departures: list } : { arrivals: list };
        }
        // v23996 — a valid empty list is an answer: the window URL has
        // nothing for Tampa (no registry feed), so falling through only
        // swapped "empty" for "empty", and a failure for "empty" too.
        return wantDep ? { departures: [] } : { arrivals: [] };
      }
      console.warn(`[FIDS] TPA feed HTTP ${r.status}`);
      throw _feedDownError('TPA', { error: (r.status === 403 || r.status === 429) ? 'blocked' : 'error' });
    } catch (e) {
      console.warn(`[FIDS] TPA feed: ${e.message}`);
      throw e;
    }
  }
  // ── YQM: Moncton's own cyqm.ca feed instead of AeroDataBox ──────────
  //
  // v23270 — RETRY, THEN LAST-GOOD. NEVER SILENTLY SWAP SOURCES.
  //
  // cyqm.ca sits behind a WordPress security plugin that answers a share of
  // requests with an HTML 403 page ('WP Remote Firewall — Blocked because of
  // Malicious Activities') instead of JSON. Measured here over 26 requests,
  // with and without a browser User-Agent: ~30% blocked, scattered rather
  // than bursty, and identical either way — so it is not bot detection we can
  // dress around, and it hits the live boards exactly as it hits us.
  //
  // Every one of those used to drop the WHOLE Moncton list onto the ADB
  // scrape for that cycle, and the two sources do not agree: measured on the
  // live board, cyqm gave 9 departures where ADB gave 12, ADB carries
  // revisedTime and an aircraft type where cyqm carries neither. So roughly
  // every third poll reshaped the board — which is what kept knocking the
  // pinned gate screens off their gate (see _fidsPinnedSub in fids-core).
  //
  // Three attempts kill ~97% of the blocks on their own (0.3³). Whatever
  // still gets through falls to this feed's OWN last-good list — the same
  // rule Orlando already follows, for the same reason: a slightly stale list
  // from the right source beats a fresh list from a different one. ADB
  // remains the cold-start floor, for a display that has never seen cyqm.
  if (iata === 'YQM') {
    const seg = direction === 'Departure' ? 'departures' : 'arrivals';
    // v23826 — THROUGH THE WORKER, NOT FROM EVERY SCREEN.
    // This called cyqm.ca directly from the browser, which made YQM the only
    // airport in the estate fetched client-side. Their endpoint blocks by IP:
    // the stream box stayed allowed and kept drawing, while the displays got
    // 403 and drew nothing. It also required them to send CORS headers, and a
    // firewall block page carries none — so the failure arrived as an opaque
    // CORS error rather than as a status anyone could act on.
    //
    // One origin asks now. The last-good cache below is untouched and still
    // covers an outage; this only changes who does the asking.
    const yqmUrl = `https://fids-proxy.n-leblanc1984.workers.dev/yqm/flights/${seg}`;
    const _yqmDir = direction === 'Departure' ? 'dep' : 'arr';
    const _yqmLastGood = () => {
      // v23996 — and say how old it is, so the board can say so too.
      if (window._yqmLastGood && window._yqmLastGood[seg]) {
        const _t = (window._yqmLastGoodTs || {})[seg] || null;
        if (!_t || (Date.now() - _t) < 180 * 60000) {
          _feedCallNote['YQM|' + _yqmDir] = { state: 'stale-local', asOf: _t };
          return window._yqmLastGood[seg];
        }
      }
      try {
        const ls = JSON.parse(localStorage.getItem('fids_yqm_lastgood_' + seg) || 'null');
        if (ls && ls.out && (Date.now() - ls.ts) < 180 * 60000) {
          console.warn(`[FIDS] YQM cyqm.ca blocked — serving last-good ${seg} (${Math.round((Date.now() - ls.ts) / 60000)}min old)`);
          _feedCallNote['YQM|' + _yqmDir] = { state: 'stale-local', asOf: ls.ts };
          return ls.out;
        }
      } catch (e) {}
      return null;
    };
    // When this screen's own last good list is from (0 when it has none).
    const _yqmLocalAt = () => {
      try {
        if (window._yqmLastGood && window._yqmLastGood[seg]) return (window._yqmLastGoodTs || {})[seg] || 0;
        const ls = JSON.parse(localStorage.getItem('fids_yqm_lastgood_' + seg) || 'null');
        return (ls && ls.out && ls.ts) || 0;
      } catch (e) { return 0; }
    };
    let _lastWhy = '';
    // What the worker called the last refusal ("blocked" or "error").
    let _yqmFail = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
      // v24320 — a try that hangs (cyqm.ca takes the question and never
      // answers) is given up after 15 s; the last try brings the last good
      // list, so it is given the time a slow worker needs. Once an answer has
      // begun, a slow line has a minute for the rest of it.
      const _askedAt = Date.now();
      const _stop = typeof AbortController === 'function' ? new AbortController() : null;
      let _stopAt = _stop ? setTimeout(() => _stop.abort(), attempt === 3 ? 40000 : 15000) : 0;
      try {
        // v23996 — a refusal still answers 503, so these three tries run as
        // they always have. Only the LAST try asks the worker for its last
        // good copy (?lastgood=1), for a screen that has none of its own.
        // v24294 — never from the browser's own cache: the answer says
        // max-age=30, and a load the brain starts within 30 s of the last one
        // came back from that cache without the touchdown or takeoff it was
        // started for.
        const r = await fetch(attempt === 3 ? yqmUrl + '?lastgood=1' : yqmUrl, { cache: 'no-store', headers: { 'Accept': 'application/json' }, signal: _stop ? _stop.signal : undefined });
        if (_stopAt) { clearTimeout(_stopAt); _stopAt = setTimeout(() => _stop.abort(), 60000); }
        if (!r.ok) { _lastWhy = `HTTP ${r.status}`; } // i18n-ok: debug
        if (!r.ok) {
          try { _yqmFail = String((r.headers && r.headers.get('X-Feed-State')) || '') || 'error'; } catch (eH) { _yqmFail = 'error'; }
        }
        else {
          const raw = await r.json();
          // v23996 — the worker's own last good copy (cyqm.ca refused it) is
          // marked in the headers; it is shown, and said to be, from then —
          // unless this screen's own list is as new or newer.
          _feedNote('YQM', _yqmDir, r, raw);
          const _yqmNote = _feedCallNote['YQM|' + _yqmDir];
          if (_yqmNote && _yqmNote.state === 'stale') {
            const _mine = _yqmLocalAt();
            if (_mine && (!_yqmNote.asOf || _mine >= _yqmNote.asOf)) {
              const _own = _yqmLastGood();
              if (_own) return _own;
            }
          }
          const _yqmAsOf = (_yqmNote && _yqmNote.state === 'stale' && _yqmNote.asOf) ? _yqmNote.asOf : Date.now();
          const rowsFeed = Array.isArray(raw) ? raw : (Array.isArray(raw && raw.flights) ? raw.flights : []);
          // v24216 — each takeoff note to the departure row it fits
          // (yqmFoldTakeoffs), before the rows are mapped.
          // v24294 — the worker folds the notes itself and says so (X-Feed-Up:
          // rx, yqmServeUp in workers/fids-proxy.js), and then stamps the rows:
          // this page asks the notes only when the answer does not say it
          // (an older worker, notes the worker could not read fresh), and folds
          // them as before (departures only; never fails, see yqmTakeoffNotes).
          let _upDone = false;
          try { _upDone = direction === 'Departure' && String((r.headers && r.headers.get('X-Feed-Up')) || '') === 'rx'; } catch (eU) { _upDone = false; }
          const rowsAll = (direction === 'Departure' && !_upDone) ? yqmFoldTakeoffs(rowsFeed, await yqmTakeoffNotes()) : rowsFeed;
          // v23918 — the rows the worker remembered go to the gate maps'
          // evidence only (yqmSplitRemembered); the board lists the rest.
          const _split = yqmSplitRemembered(rowsAll, direction);
          try {
            window._yqmRemembered = window._yqmRemembered || { ap: 'YQM' };
            window._yqmRemembered[seg] = _split.kept;
          } catch (eK) {}
          const list = _split.list;
          console.log(`[FIDS] YQM cyqm.ca feed ${direction}: ${list.length} flights (attempt ${attempt})`);
          if (list.length) {
            // The CYQM webhook subscription was wired but BYPASSED the moment
            // the native feed adopted.
            // Pushes carry the reg — the exact field neither cyqm.ca nor
            // ADB's by-number endpoint served for PD2293 (console: 'Direct
            // inbound resolved: PD2293 reg: (pending)' while the portal
            // showed C-GKQE). Merge ONLY the airframe identity back in.
            try { await _yqmCacheAircraftMerge(list, direction, 'CYQM'); } catch (e2) {}
            const out = direction === 'Departure' ? { departures: list } : { arrivals: list };
            window._yqmLastGood = window._yqmLastGood || {};
            window._yqmLastGood[seg] = out;
            window._yqmLastGoodTs = window._yqmLastGoodTs || {};
            window._yqmLastGoodTs[seg] = _yqmAsOf;
            // Persist so a display that reboots into a blocked cycle still
            // opens on Moncton's own list rather than a different source.
            try { localStorage.setItem('fids_yqm_lastgood_' + seg, JSON.stringify({ ts: _yqmAsOf, out })); } catch (e3) {}
            return out;
          }
          _lastWhy = 'empty';
        }
      } catch (e) {
        // A blocked response is served as HTML, so this is usually the JSON
        // parser rather than the network.
        _lastWhy = e.message;
      } finally { if (_stopAt) clearTimeout(_stopAt); }
      // A screen with no list to show (none of its own, or one past its three
      // hours) goes from a try that hung straight to the last one, and not on
      // with "Loading flights". One that has a list asks again as before.
      if (attempt < 3 && Date.now() - _askedAt > 6000 && Date.now() - _yqmLocalAt() >= 180 * 60000) attempt = 2;
      else if (attempt < 3) await new Promise(rs => setTimeout(rs, 1200));
    }
    console.warn(`[FIDS] YQM cyqm.ca feed ${direction}: ${_lastWhy} after 3 attempts`);
    const _stale = _yqmLastGood();
    if (_stale) return _stale;
    // v23996 — cyqm.ca refused all three tries and no list of its own is left
    // anywhere. The window URL below is Moncton's second source (the webhook
    // cache): rows from it are live, but an empty answer from it is not "no
    // flights" — the board says the live data is unavailable (_feedSettle).
    if (_lastWhy !== 'empty') {
      _feedCallNote['YQM|' + _yqmDir] = { state: _yqmFail === 'blocked' ? 'blocked' : 'error', asOf: null };
    }
    console.warn('[FIDS] YQM: no cyqm.ca list ever seen — falling back to ADB scrape');
  }
  // ── MCO: native GOAA feed instead of the ADB scrape ─────────────────
  // Orlando isn't an ADB airport for us — the worker proxies MCO's own
  // flights API (api.goaa.aero) at /flights/mco and returns it in the
  // exact ADB-native shape this function otherwise produces, so the rest
  // of the pipeline is unchanged. Carries real gate/terminal/belt data.
  if (iata === 'MCO') {
    const dir = direction === 'Departure' ? 'dep' : 'arr';
    const mcoUrl = `https://fids-proxy.n-leblanc1984.workers.dev/flights/mco?direction=${dir}`;
    try {
      // v23099 — ONE RETRY, SHORT BACKOFF. On a freshly rebooted stream box
      // localStorage is empty (run.sh still wipes the profile), so a single
      // dropped request used to blank the board for a whole 5-minute poll
      // cycle with no error anywhere — Measured:
      // the feed itself is healthy (872 dep / 761 arr, CORS correct); the
      // board just gave up on the first miss.
      let r = await fetch(mcoUrl).catch(function () { return null; });
      if (!r || !r.ok) {
        await new Promise(function (rs) { setTimeout(rs, 4000); });
        r = await fetch(mcoUrl);
      }
      if (r.ok) {
        const json = await r.json();
        _feedNote('MCO', dir, r, json);
        // v23996 — what the worker said about GOAA's list, kept aside: the
        // ADB enrichment below asks the window URL for MCO, and its answer
        // (also GOAA, so also failing in a block) would otherwise replace it
        // and turn a stale list into "live". The copy kept here is dated from
        // when the worker had it good, not from when this screen received it.
        const _mcoNote = _feedCallNote['MCO|' + dir] || null;
        const _mcoAsOf = (_mcoNote && _mcoNote.state === 'stale' && _mcoNote.asOf) ? _mcoNote.asOf : Date.now();
        let list = direction === 'Departure' ? (json.departures || []) : (json.arrivals || []);
        const homeKey = direction === 'Departure' ? 'departure' : 'arrival';
        // ── Collapse multi-leg "via" rows into one, reconstruct routing ────
        // A through-flight (MCO→LAS→SMF) comes back as one row per downstream
        // leg — same flight number, same departure time — which reads as a
        // duplicate on the board. Group by physical MCO movement (number +
        // scheduled time), then from the via chain (each leg carries its stop
        // + sequence) show the FINAL destination with the intermediate stop
        // noted: "SMF (via LAS)". Departures only; arrivals just de-dupe.
        const groups = {};
        for (const f of list) {
          const side = f[homeKey] || {};
          const t = (side.scheduledTime && (side.scheduledTime.utc || side.scheduledTime.local)) || '';
          const k = (f.number || '') + '|' + t;
          (groups[k] = groups[k] || []).push(f);
        }
        list = Object.keys(groups).map(k => {
          const legs = groups[k].slice().sort((a, b) => ((a._mcoViaSeq || 0) - (b._mcoViaSeq || 0)));
          const rep = legs[0];  // all legs share the MCO gate/terminal/time
          if (direction === 'Departure' && legs.length > 1) {
            const stops = legs.map(l => l._mcoVia).filter(Boolean);   // sorted by seq
            const finalDest = stops[stops.length - 1];                // last stop = destination
            const vias = stops.slice(0, -1);                          // earlier = intermediate
            if (finalDest && rep.arrival && rep.arrival.airport) rep.arrival.airport.iata = finalDest;
            if (vias.length) rep._mcoViaStop = vias.join(', ');
            // Feed-code stop list (route order, final last) for the flip.
            if (stops.length > 1) rep._stops = stops.map(c => ({ iata: c, city: '' }));
          }
          return rep;
        });
        // ── Fill the Terminal column with the terminal LETTER (A/B/C) ──────
        // Prefer the feed's own terminal letter (authoritative — that's where
        // check-in / baggage claim is). Only when the feed leaves it blank do
        // we derive it from the gate number as a fallback.
        for (const f of list) {
          const side = f[homeKey];
          if (!side) continue;
          // Emit the plain terminal LETTER (A/B/C). NOT "Terminal A" — the
          // downstream belt synthesis strips a leading "T" (T1→1), which would
          // mangle "Terminal A" into "erminal A" and corrupt the carousel.
          const raw = (side.terminal == null ? '' : String(side.terminal)).trim().toUpperCase();
          const letter = /^[ABC]$/.test(raw) ? raw : mcoTerminal(side.gate);
          side.terminal = letter || (raw || null);
        }
        // ── Enrich with AeroDataBox (USE BOTH SERVICES) ────────────────────
        // The GOAA feed carries the real gates/terminal/belt but NO aircraft
        // type, registration or live position — so gate screens came up blank.
        // Pull those from the matching ADB flight while keeping the feed's
        // gate data authoritative. Best-effort: if ADB is empty/rate-limited
        // for MCO the feed still shows on its own. (Flights neither service
        // has aircraft for — some smaller carriers — stay blank; unavoidable.)
        try {
          const _tz = (AP[iata] || {}).tz || null;
          const _now = new Date();
          const _past  = new Date(_now.getTime() - 2 * 3600000);
          const _mid   = new Date(_now.getTime() + 10 * 3600000);
          const _ahead = new Date(_now.getTime() + 22 * 3600000);
          const _a1 = await adbFetchWindow(iata, direction, fmt12(_past, _tz), fmt12(_mid, _tz));
          await new Promise(r => setTimeout(r, 1200));
          const _a2 = await adbFetchWindow(iata, direction, fmt12(_mid, _tz), fmt12(_ahead, _tz));
          const _adbList = [
            ...(direction === 'Departure' ? (_a1.departures || []) : (_a1.arrivals || [])),
            ...(direction === 'Departure' ? (_a2.departures || []) : (_a2.arrivals || []))
          ];
          // Match on flight number + scheduled time to the minute.
          const _mcoKey = (f) => {
            const num = String(f.number || '').replace(/\s+/g, '').toUpperCase();
            const s = direction === 'Departure' ? f.departure : f.arrival;
            const utc = (s && s.scheduledTime && (s.scheduledTime.utc || s.scheduledTime.local)) || '';
            return num ? (num + '|' + String(utc).slice(0, 16)) : '';
          };
          const _adbByKey = {};
          for (const af of _adbList) { const k = _mcoKey(af); if (k && !_adbByKey[k]) _adbByKey[k] = af; }
          let _enriched = 0;
          for (const ff of list) {
            const af = _adbByKey[_mcoKey(ff)];
            if (!af) continue;
            if (af.aircraft && !ff.aircraft) ff.aircraft = af.aircraft;
            if (af.reg && !ff.reg) ff.reg = af.reg;
            if (af.callSign && !ff.callSign) ff.callSign = af.callSign;
            if (af.location && !ff.location) ff.location = af.location;
            _enriched++;
          }
          console.log(`[FIDS] MCO ADB enrich ${direction}: ${_enriched}/${list.length} flights got aircraft/position`);
        } catch (e) {
          console.warn(`[FIDS] MCO ADB enrich ${direction}: ${e.message} — feed shows without aircraft/position`);
        }
        // Same webhook aircraft merge as Moncton/TPA
        // — no-ops until a KMCO Flight-Alert subscription
        // feeds the cache. MCO's window-scoped enrichment above is already
        // foreign-leg-proof (airport-scoped list, minute-keyed match); this
        // adds the push path for tails ADB's scrape misses.
        try { await _yqmCacheAircraftMerge(list, direction, 'KMCO'); } catch (e3) {} // i18n-ok: code
        console.log(`[FIDS] MCO feed ${iata} ${direction}: ${list.length} flights (deduped)`);
        // Cache this good GOAA result so a transient blip on the next poll
        // returns the last-known GOAA list instead of swapping the whole board
        // to ADB's conflicting gate assignments (that was the Delta↔Frontier
        // flip-flop on gate 71). GOAA is the ONLY source for the flight list;
        // ADB is enrichment only.
        const _mcoOut = direction === 'Departure' ? { departures: list } : { arrivals: list };
        window._mcoLastGood = window._mcoLastGood || {};
        window._mcoLastGood[dir] = _mcoOut;
        window._mcoLastGoodTs = window._mcoLastGoodTs || {};
        window._mcoLastGoodTs[dir] = _mcoAsOf;
        // Persist across page loads: a fresh load with GOAA momentarily down
        // must serve GOAA's OWN recent list, never a different source.
        try { localStorage.setItem('fids_mco_lastgood_' + dir, JSON.stringify({ ts: _mcoAsOf, out: _mcoOut })); } catch (e) {}
        if (_mcoNote) _feedCallNote['MCO|' + dir] = _mcoNote; else delete _feedCallNote['MCO|' + dir];
        return _mcoOut;
      }
      // Non-OK — NEVER fall through to the ADB scrape
      // ; the gate flipped American↔United on
      // load). Order: this session's last-good → localStorage last-good
      // (≤15 min) → EMPTY list. An empty cycle self-heals on the next poll;
      // a wrong-airline gate does not.
      console.warn(`[FIDS] MCO feed ${iata} ${direction}: HTTP ${r.status} — GOAA-only fallback chain`);
      return _mcoFallback(direction, dir);
    } catch (e) {
      console.warn(`[FIDS] MCO feed ${iata} ${direction}: ${e.message} — GOAA-only fallback chain`);
      return _mcoFallback(direction, dir);
    }
    function _mcoFallback(direction, dir) {
      // v23996 — each answer here says what it is (stale since when, or none).
      // The copy in memory keeps the same 3-hour ceiling as the stored one.
      var _mcoMemTs = (window._mcoLastGoodTs || {})[dir] || null;
      if (window._mcoLastGood && window._mcoLastGood[dir] && (!_mcoMemTs || (Date.now() - _mcoMemTs) < 180 * 60000)) {
        _feedCallNote['MCO|' + dir] = { state: 'stale-local', asOf: _mcoMemTs };
        return window._mcoLastGood[dir];
      }
      try {
        var _ls = JSON.parse(localStorage.getItem('fids_mco_lastgood_' + dir) || 'null');
        // v23099 — the cap was 15 minutes, after which an outage flipped the
        // board to EMPTY. A stale GOAA list beats a blank public display:
        // the row pipeline already drops past flights, so a few-hours-old
        // list still reads correctly, and the GOAA-only rule (never ADB for
        // the list) is preserved. 3-hour ceiling so a day-old list can't show.
        if (_ls && _ls.out && (Date.now() - _ls.ts) < 180 * 60000) {
          console.warn('[FIDS] MCO: GOAA down — serving localStorage last-good (' + Math.round((Date.now() - _ls.ts) / 60000) + 'min old)');
          _feedCallNote['MCO|' + dir] = { state: 'stale-local', asOf: _ls.ts };
          return _ls.out;
        }
      } catch (e2) {}
      console.warn('[FIDS] MCO: GOAA down, no usable cache — EMPTY list this cycle (never ADB for the list)');
      _feedCallNote['MCO|' + dir] = { state: 'unavailable-local', asOf: null };
      return direction === 'Departure' ? { departures: [] } : { arrivals: [] };
    }
  }
  // ── ADB SCRAPE: source of truth for the flight LIST ─────────────────
  // The airport scrape gives us the complete schedule for the lookahead
  // window. We always do this — cache cannot replace it because webhooks
  // only deliver updates for flights that already exist in ADB's system.
  const tz = (AP[iata] || {}).tz || null;
  const now=new Date(),
        past=new Date(now.getTime()-2*3600000),
        mid=new Date(now.getTime()+10*3600000),
        ahead=new Date(now.getTime()+22*3600000);
  const r1 = await adbFetchWindow(iata, direction, fmt12(past, tz), fmt12(mid, tz));
  await new Promise(r => setTimeout(r, 1500));
  const r2 = await adbFetchWindow(iata, direction, fmt12(mid, tz), fmt12(ahead, tz));
  const key=f=>(f.number||'')+'|'+(f.departure?.scheduledTime?.utc||f.arrival?.scheduledTime?.utc||'');
  const seen=new Set();
  const merge=(raw)=>{
    const list=direction==='Departure'?(raw.departures||[]):(raw.arrivals||[]);
    return list.filter(f=>{const k=key(f);if(seen.has(k))return false;seen.add(k);return true;});
  };
  const scrapeList = [...merge(r1),...merge(r2)];

  // ── CACHE OVERLAY: merge in fresher webhook-fed records ─────────────
  // For each cached flight, find the matching scrape entry and replace it
  // (cache has fresher status/reg/gate from real-time pushes). Cached
  // entries with no matching scrape entry are dropped — webhooks can
  // deliver stale records ADB no longer considers active.
  const _CACHED_AIRPORTS = { 'YQM': 'CYQM' };
  const cachedIcao = _CACHED_AIRPORTS[iata];
  if (cachedIcao && scrapeList.length > 0) {
    try {
      const dirParam = direction === 'Departure' ? 'dep' : 'arr';
      const cacheUrl = `https://fids-proxy.n-leblanc1984.workers.dev/flights/cached/${cachedIcao}?direction=${dirParam}`;
      const cacheR = await fetch(cacheUrl);
      if (cacheR.status === 200) {
        const cacheJson = await cacheR.json();
        if (cacheJson && Array.isArray(cacheJson.flights) && cacheJson.flights.length > 0) {
          // Freshness gate — drop webhook records >90 min old
          const cutoffMs = Date.now() - 90 * 60 * 1000;
          const fresh = cacheJson.flights.filter(rec => {
            try { return new Date(rec.received_at).getTime() >= cutoffMs; } catch(e) { return false; }
          });
          // Normalize webhook integer enums to airport-scrape string format.
          // CRITICAL: every value here must match what downstream code looks for
          // when it does `f.status === 'cancelled'` etc. The whole codebase uses
          // lowercase British spellings ('cancelled' not 'Canceled'). Previous
          // version returned PascalCase American 'Canceled' — that meant
          // cancellations from the Moncton webhook silently never propagated to
          // the board (e.g. AC1985 stayed showing as scheduled even after it
          // was cancelled, AC7753 might have been filtered out entirely).
          const _STATUS_ENUM = {
            0: 'scheduled',     // Unknown → treat as scheduled (safe default)
            1: 'scheduled',     // Expected — AeroDataBox's default for every planned flight, i.e. its "Scheduled" (v23968 keeps the AIRPORTS' own "Expected", not this enum)
            2: 'active',        // EnRoute (in flight)
            3: 'scheduled',     // CheckIn (pre-boarding)
            4: 'boarding',      // Boarding
            5: 'gateclosed',    // GateClosed
            6: 'departed',      // Departed
            7: 'delayed',       // Delayed
            8: 'active',        // Approaching (still airborne, near arrival)
            9: 'arrived',       // Arrived
            10: 'cancelled',    // Canceled — was 'Canceled' (American), now matches British 'cancelled' the rest of the code uses
            11: 'diverted',     // Diverted
            12: 'cancelled'     // CanceledUncertain — treat as cancelled too. Better to over-mark as cancelled than under-mark
          };
          const _CSSTATUS_ENUM = { 0: 'Unknown', 1: 'IsOperator', 2: 'IsCodeshared' };
          const _QUALITY_ENUM = {
            0: 'Basic', 1: 'Live', 2: 'LiveBasicAircraft', 3: 'LiveFull', 4: 'LiveSchedule'
          };
          const _normQ = (q) => Array.isArray(q) ? q.map(x => typeof x === 'number' ? (_QUALITY_ENUM[x] || String(x)) : x) : q;
          const _norm = (f) => {
            if (!f || typeof f !== 'object') return f;
            if (typeof f.status === 'number') f.status = _STATUS_ENUM[f.status] || String(f.status);
            if (typeof f.codeshareStatus === 'number') f.codeshareStatus = _CSSTATUS_ENUM[f.codeshareStatus] || String(f.codeshareStatus);
            if (f.departure && Array.isArray(f.departure.quality)) f.departure.quality = _normQ(f.departure.quality);
            if (f.arrival && Array.isArray(f.arrival.quality)) f.arrival.quality = _normQ(f.arrival.quality);
            return f;
          };
          // Build lookup by key; when a cached flight matches a scraped one, overlay
          const cacheByKey = {};
          for (const rec of fresh) {
            const cf = _norm(rec.flight);
            if (cf) cacheByKey[key(cf)] = cf;
          }
          let overlaidCount = 0;
          for (let i = 0; i < scrapeList.length; i++) {
            const k = key(scrapeList[i]);
            if (cacheByKey[k]) {
              scrapeList[i] = cacheByKey[k];
              overlaidCount++;
            }
          }
          if (overlaidCount > 0) {
            console.log(`[FIDS] CACHE OVERLAY ${iata} ${direction}: enhanced ${overlaidCount}/${scrapeList.length} flights with webhook data`);
          } else {
            console.log(`[FIDS] CACHE OVERLAY ${iata} ${direction}: no matching flights to overlay (cache has ${fresh.length}, scrape has ${scrapeList.length})`);
          }
        }
      }
    } catch(e) {
      console.warn(`[FIDS] CACHE OVERLAY ${iata} ${direction}: ${e.message} — continuing with ADB scrape only`);
    }
  }

  return direction==='Departure'?{departures:scrapeList}:{arrivals:scrapeList};
}
