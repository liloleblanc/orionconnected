/* THE HOURS OF A TV (v24319)
 *
 * A TV of the Screens list can have hours (`hours` on its line, set in the
 * Studio): outside them its picture is black, with the time at the airport,
 * small and dim, in another place each minute. The time says that the TV works
 * and nothing is burnt into it. The page under it goes on as it was: it reads
 * its flights and its line, and nothing is loaded anew when it comes back.
 *
 * The picture never goes black
 *   - while a flight of this TV is still to be shown: one that leaves or lands
 *     in the next 90 minutes, one that is late, one that has just landed and
 *     whose bags are on the belt (due, one rule for the boards and the Studio);
 *   - while the emergency screen of the airport is on (the server then sends
 *     no hours with the line);
 *   - while the page does not know its flights, or the time there: a feed that
 *     is down is not a night without flights. What it knew stands for twenty
 *     minutes, and a TV that was black until now starts black and waits two
 *     minutes for its first list, so that neither a short gap nor a page that
 *     starts again lights up a dark hall.
 * A touch or a key shows the screen for five minutes, and does nothing else: it
 * never presses what lies under the black.
 *
 * Loaded by the boards (fids, gids, bids, traffic) and the Studio player, which
 * say what they know: the line of the TV (take) and its flights (start).
 * tests/screen-hours.test.js
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.OrionScreenHours = api; api.boot(); }
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  var KEY = 'oc_screen_hours';
  var SOON_MS = 90 * 60000, WOKEN_MS = 5 * 60000, WAIT_MS = 120000, KNOWN_MS = 20 * 60000, DARK_MS = 15 * 60000, TICK_MS = 15000, MIN = 60000;
  var HM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

  function minutesOf(hm) { return Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)); }
  /** The hours of a line, checked: [{ days?, start, end }], [] for always on. */
  function clean(raw) {
    return (Array.isArray(raw) ? raw : []).map(function (one) {
      if (!one || typeof one !== 'object' || !HM.test(one.start) || !HM.test(one.end) || one.start === one.end) return null;
      var days = Array.isArray(one.days) ? one.days.filter(function (day, at, all) { return day >= 1 && day <= 7 && day % 1 === 0 && all.indexOf(day) === at; }).sort() : [];
      var out = { start: one.start, end: one.end };
      if (days.length && days.length < 7) out.days = days;
      return out;
    }).filter(Boolean).slice(0, 7);
  }
  /** The day (Monday 1 to Sunday 7) and the minutes in a zone, or null. */
  function there(ms, zone) {
    var words = root.BoardStrings;
    if (!words || !zone) return null;
    var at = new Date(ms), part = function (name) { var only = {}; only[name] = 'numeric'; return parseInt(words.date(at, '', only, zone), 10); };
    var clock = words.time(at, '', zone, { clock24: true }).split(':').map(Number);
    var day = new Date(Date.UTC(part('year'), part('month') - 1, part('day'))).getUTCDay() || 7, minutes = clock[0] % 24 * 60 + clock[1];
    return day >= 1 && minutes >= 0 ? { day: day, minutes: minutes } : null;
  }
  /** Is a TV with these hours on then? Hours that end on the next day belong to
   *  the day they begin on, as those of an advert (advertState, studio-schema.js). */
  function isOn(hours, now) {
    if (!hours.length || !now) return true;
    return hours.some(function (one) {
      var start = minutesOf(one.start), end = minutesOf(one.end), night = start > end, day = now.day;
      if (night && now.minutes < end) day = day === 1 ? 7 : day - 1;
      if (one.days && one.days.indexOf(day) === -1) return false;
      return night ? now.minutes >= start || now.minutes < end : now.minutes >= start && now.minutes < end;
    });
  }
  /** Is a flight still to be shown? flight: { at, when it leaves or lands as
   *  known now (none: yes); sched, when it was planned; revised, it has a new
   *  time; status, in the words of the feed or of the Studio; held, its Delayed
   *  or Early is the word of the airport }. After its time it is shown as long
   *  as the boards show it (_fidsBoardRowPlace), a landed one for the 45 minutes
   *  of its bags (BIDS_WINDOW_TRAIL_MS). */
  function due(flight, nowMs) {
    var word = String(flight.status || '').replace(/[\s_-]+/g, '').toLowerCase(), at = Number(flight.at);
    if (word === 'departed') return false;
    if (!(at > 0)) return true;
    var past = nowMs - at;
    if (past <= 30 * MIN) return past >= -SOON_MS;
    if (/^(arrived|landed)$/.test(word)) return past <= 45 * MIN;
    if (/^(boarding|final|finalcall|gateclosed)$/.test(word)) return past <= 60 * MIN;
    if (/^(active|enroute)$/.test(word) || /^(delayed|early)$/.test(word) && (flight.held || !flight.revised)) {
      return nowMs - (Number(flight.sched) || at) <= 180 * MIN || !!flight.revised && past <= 60 * MIN;
    }
    return false;
  }
  function hasFlight(flights, nowMs) { return flights.some(function (flight) { return due(flight, nowMs); }); }
  /** No gate or no belt yet, as the feeds and the boards write it. */
  function noPlace(text) { return !/[A-Z0-9]/i.test(String(text == null ? '' : text)) || /^\s*(TB[AD]|N\/?A)\s*$/i.test(text); }

  // ── on a page ──────────────────────────────────────────────────────────
  var state = { id: '', hours: [], zone: '', wokenAt: 0, startedAt: 0, kept: false, known: null, options: null, cover: null, spot: null, lifting: false };
  // the time as the other screens of the airport have it (FidsStatus.now), not
  // that of a TV whose own clock is wrong
  function clock() {
    try { var at = root.FidsStatus.now(); if (at > 0) return at; } catch (e) {}
    return Date.now();
  }
  function stored() { try { return JSON.parse(root.localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function store(dark) {
    try {
      if (!state.hours.length) root.localStorage.removeItem(KEY);
      else root.localStorage.setItem(KEY, JSON.stringify({ id: state.id, hours: state.hours, zone: state.zone, darkAt: dark ? Date.now() : 0 }));
    } catch (e) {}
  }
  function dark(nowMs) {
    if (!state.hours.length || Date.now() - state.wokenAt < WOKEN_MS) return false;
    var zone = state.options && state.options.zone && state.options.zone();
    if (zone) state.zone = zone;
    var now = there(nowMs, state.zone);
    if (!now || isOn(state.hours, now)) return false;
    var flights = state.options && state.options.flights(nowMs);
    if (flights) state.known = { at: Date.now(), flights: flights };
    if (state.known && Date.now() - state.known.at < KNOWN_MS) return !hasFlight(state.known.flights, nowMs);
    return !state.known && state.kept && Date.now() - state.startedAt < WAIT_MS;
  }
  function draw(nowMs) {
    var doc = root.document, on = false;
    try { on = dark(nowMs); } catch (e) { on = false; }
    if (!on) { if (state.cover && !state.lifting) { state.cover.remove(); state.cover = null; } return false; }
    if (!state.cover) {
      state.cover = doc.createElement('div');
      state.cover.id = 'ocScreenHours';
      state.cover.setAttribute('aria-hidden', 'true');
      state.cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#000;cursor:none;';
      state.spot = doc.createElement('span');
      state.spot.style.cssText = 'position:absolute;color:#3c3c3c;font:500 2.6vmax/1 system-ui,sans-serif;white-space:nowrap;';
      state.cover.appendChild(state.spot);
      doc.documentElement.appendChild(state.cover);
    }
    var minute = Math.floor(nowMs / 60000), turned = state.options && state.options.turned ? String(state.options.turned() || '') : '';
    state.spot.textContent = root.BoardStrings.time(new Date(nowMs), '', state.zone, { clock24: true });
    state.spot.style.left = 6 + minute * 37 % 79 + '%';
    state.spot.style.top = 8 + minute * 23 % 79 + '%';
    state.spot.style.transform = turned === '90' ? 'rotate(90deg)' : turned === '270' ? 'rotate(-90deg)' : '';
    return true;
  }
  function tick() {
    if (!state.id) return false;
    var on = draw(clock());
    if (state.hours.length) store(on);
    return on;
  }
  // A touch on the black: the cover is seen through at once and stays over the
  // page until the finger has gone, so that the board under it is not pressed
  // (a row of the list opens another board, which is no TV of the list).
  var TOUCHES = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'contextmenu', 'keydown'];
  function lift() { state.lifting = false; if (!state.cover) return; state.cover.remove(); state.cover = null; tick(); }
  function touched(event) {
    var first = event.type === 'pointerdown' || event.type === 'keydown', was = !!state.cover;
    if (first && state.hours.length) state.wokenAt = Date.now();
    if (!was) return;
    event.stopImmediatePropagation();
    if (event.type === 'click' || event.type === 'contextmenu' || event.type === 'keydown') event.preventDefault();
    if (event.type === 'keydown') { lift(); return; }
    if (first && !state.lifting) { state.lifting = true; state.cover.style.opacity = '0'; root.setTimeout(lift, 10000); }
    if (event.type === 'pointerup' || event.type === 'pointercancel') root.setTimeout(lift, 400);
  }
  /** The line of this TV, as the server has just said it. */
  function take(line) {
    if (!state.id || !line || !line.claimed || line.provisional) return;
    state.hours = clean(line.hours);
    if (!state.hours.length) store(false);
    tick();
  }
  /** What it goes by, for whoever looks why a TV is black or is not. */
  function says() {
    var flights = null;
    try { flights = state.options.flights(); } catch (e) {}
    return { id: state.id, hours: state.hours.length, black: !!state.cover, flights: flights && flights.filter(function (flight) { return due(flight, clock()); }) };
  }
  /** What a page knows: zone() of its airport, flights(nowMs) (null: not read
   *  or the feed is down), turned() '90', '270' or ''. */
  function start(options) {
    state.options = options;
    if (!state.id) return;
    root.setInterval(tick, TICK_MS);
    tick();
  }
  // in the head of a page, before it draws: black at once where it was black a
  // moment ago, and not when it opens for the emergency screen
  function boot() {
    try {
      if (root.self !== root.top) return;
      var asked = new URLSearchParams(root.location.search), id = asked.get('screen') || '', was = stored();
      if (!/^[A-HJ-NP-Z2-9]{6}$/.test(id)) return;
      state.id = id;
      state.startedAt = Date.now();
      TOUCHES.forEach(function (name) { root.addEventListener(name, touched, true); });
      if (!was || was.id !== id || asked.get('emergency') === '1') return;
      state.hours = clean(was.hours);
      state.zone = String(was.zone || '');
      state.kept = Date.now() - Number(was.darkAt || 0) < DARK_MS;
      tick();
    } catch (e) {}
  }
  return { clean: clean, there: there, isOn: isOn, due: due, hasFlight: hasFlight, noPlace: noPlace, take: take, start: start, says: says, boot: boot, KEY: KEY };
});
