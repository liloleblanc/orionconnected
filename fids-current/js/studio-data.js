(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // v23970 — statuses travel as these canonical English codes ('On time',
  // 'Boarding'…): the scene rules compare them, and studio-render.js turns
  // them into the screen's language (statusText) only when it draws them.
  // THE EXAMPLE FLIGHTS OF THE STUDIO (js/studio-examples.js): those of the
  // airport it is open for, the same as in the previews of the real boards.
  // Only the Studio's page has that file, beside this one: the player shows
  // the live flights or none, and never an example.
  const root = typeof globalThis !== 'undefined' ? globalThis : {};
  let previewAirport = 'YQM';
  function exampleTable() {
    if (root.OrionStudioExamples) return root.OrionStudioExamples;
    return typeof module === 'object' && module.exports && typeof require === 'function' ? require('./studio-examples.js') : null;
  }
  // the city of a code as the boards name it (shared-names.js), in the letters
  // a feed writes it in: Port of Spain, Val-d'Or, Fort McMurray
  function cityName(code) {
    const said = root.FIDS_SHARED_CITY && root.FIDS_SHARED_CITY[code];
    if (typeof said !== 'string') return code;
    return said.toLowerCase().replace(/(^|-d'|[\s\-(./])(mc)?(\p{L})/gu, function (all, before, mac, letter) { return before + (mac ? 'Mc' : '') + letter.toUpperCase(); })
      .replace(/([\s-])(Of|De|La)(?=[\s-])/g, function (all, before, word) { return before + word.toLowerCase(); });
  }
  function exampleRows(iata, direction) {
    const table = exampleTable();
    if (!table) return [];
    return table.of(iata)[direction === 'arrivals' ? 'arr' : 'dep'].map(function (one) {
      const row = { flight: one.airline + ' ' + one.number, airline: one.airline, city: cityName(one.far), airport: one.far, gate: one.gate, belt: one.belt, time: readableTime('T' + one.time), status: readableStatus(one.status) };
      delete row[direction === 'arrivals' ? 'gate' : 'belt'];
      return row;
    });
  }
  // what stands there before the first answer is in: the list of the airport
  // the Studio was opened for last (choose)
  const PREVIEW_FLIGHTS = Object.freeze({
    get departures() { return exampleRows(previewAirport, 'departures'); },
    get arrivals() { return exampleRows(previewAirport, 'arrivals'); }
  });
  // the example weather of the airport, as a TV reads the real one (metWeather)
  function exampleWeather(iata, timezone) {
    const table = exampleTable(), place = root.AIRPORT_COORDS && root.AIRPORT_COORDS[iata], words = root.BoardStrings;
    const read = table && place ? metWeather(table.weather(place[0], place[1], Date.now()), words && words.tempUnit ? words.tempUnit('', timezone) : 'C') : null;
    return read || { temperature: 22, unit: 'C', key: 'wxClear', code: 0 };
  }

  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function readableTime(value) {
    const match = String(value || '').match(/[T\s](\d{1,2}):(\d{2})/);
    if (!match) return String(value || '');
    const hour = Number(match[1]);
    const minute = match[2];
    if (!Number.isFinite(hour)) return String(value || '');
    return String((hour % 12) || 12) + ':' + minute + ' ' + (hour >= 12 ? 'PM' : 'AM'); // i18n-ok: code (studio-render reads it back as a 24-hour time)
  }

  // v24237 — statuses with a word of their own on a TV, before the table
  // below: Landed (down, not yet at the gate, v24120) and Early have their
  // words in the store; Approaching is still in the air, and Unknown is the
  // neutral Scheduled. By word, with the codes the feeds send for it.
  const STATUS_OWN = Object.freeze({ Landed: ['landed'], Early: ['early'], 'En route': ['approaching'], Scheduled: ['unknown'] });

  function readableStatus(value) {
    const status = String(value || '').replace(/[\s_-]+/g, '').toLowerCase();
    const labels = {
      // v23968 — the airport's own neutral word, kept: "On Time" is On time,
      // "Expected" is Expected, and "Scheduled" or nothing is Scheduled. Both
      // used to read On time here, a claim the airport never made, and the
      // feed's own 'ontime' fell through to the raw code.
      ontime: 'On time', scheduled: 'Scheduled', expected: 'Expected', active: 'En route', enroute: 'En route', // i18n-ok: data
      // v23925 — the shared router passes a final call through as 'final'.
      boarding: 'Boarding', final: 'Final call', finalcall: 'Final call', gateclosed: 'Gate closed', departed: 'Departed', // i18n-ok: data
      arrived: 'Arrived', landed: 'Arrived', delayed: 'Delayed', cancelled: 'Cancelled', // i18n-ok: data
      canceled: 'Cancelled', diverted: 'Diverted' // i18n-ok: data
    };
    for (const word in STATUS_OWN) if (STATUS_OWN[word].indexOf(status) !== -1) return word;
    return labels[status] || String(value || 'Scheduled'); // i18n-ok: data
  }

  function normalizeFlight(value) {
    const flight = value || {};
    const destination = flight.destination || flight.dest || flight.city || flight.origin || '';
    const out = {
      flight: flight.flight || flight.number || flight.TRN || '',
      airline: flight.airline || flight.CXR || String(flight.flight || '').slice(0, 2),
      city: destination,
      airport: flight.airport || flight.code || flight.CTY || '',
      gate: flight.gate || flight.terminal || '',
      belt: flight.belt || flight.bags || '',
      time: flight.time || flight.sched || flight.scheduled || flight.stt || '',
      status: flight.status || flight.state || ''
    };
    if (Number.isFinite(flight.at)) out.at = flight.at;
    // v24291 - what holds the row on a TV (normalizeOperationalFlight, tvRows)
    if (typeof flight.held === 'boolean') out.held = flight.held;
    if (flight.newTime === true) out.newTime = true;
    return out;
  }

  // A feed's time ('2026-12-17 14:40Z', '2026-12-17 10:40-04:00') as a
  // moment, or null: the TV sorts and windows its rows by it.
  function stampOf(value) {
    const text = String(value && typeof value === 'object' ? (value.utc || value.local || '') : value || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}[T ]\d{1,2}:\d{2}/.test(text)) return null;
    const ms = Date.parse(text.replace(' ', 'T'));
    return Number.isFinite(ms) ? ms : null;
  }

  // v24291 - ONE SET OF STATUS RULES (js/flight-status.js). A TV printed the
  // word of the airport as it came: no word held back while the own time of
  // the row says it has not happened yet, no Delayed or Early from a new
  // time, Arrived on a departures TV, nothing for CanceledUncertain. With the
  // rules of the boards on the page (page.FidsStatus), a row reads what the
  // board beside the TV reads: its stamp from the server when it carries a
  // good one, else the rules here, at the margin of the whole list, read once
  // per list (statusRules). Without the file, or for a row the rules cannot
  // read, the word of the airport, as before.
  function statusRules(page, values, mode) {
    const S = page && page.FidsStatus;
    if (!S || typeof S.code !== 'function' || typeof S.claimAheadMs !== 'function') return null;
    try {
      return { S: S, mode: mode, margin: S.claimAheadMs(values, mode), now: typeof S.now === 'function' ? S.now() : Date.now() };
    } catch (error) { return null; }
  }
  function ruledStatus(flight, ctx) {
    try { return ctx.S.code(flight, ctx.mode, ctx.now, ctx.margin) || flight.status; } catch (error) { return flight.status; }
  }
  // v24291 - WHAT HOLDS A ROW ON A TV past its time is the word of the
  // airport, as on the boards (fids-core.js _gateFlightLive and
  // _fidsBoardRowPlace): Boarding, Final call, Gate closed or Delayed in its
  // own word (held). A Delayed the rules worked out from a new time beside a
  // neutral word is not held: it leaves with that new time, as any other row.
  // The rules never change one of these words (judge gives each back as it
  // is, and withholds only a word that says the flight has gone), so the
  // word alone decides. newTime: the row has a time more than a minute past
  // its schedule (_gateDelayHasTime), so a gate keeps its Delayed only the
  // grace past that time.
  const HELD_WORDS = /^(boarding|final|finalcall|gateclosed|delayed)$/;

  function normalizeOperationalFlight(value, direction, ctx) {
    const flight = value || {};
    const arrival = direction === 'arrivals';
    const movement = arrival ? (flight.arrival || {}) : (flight.departure || {});
    const other = arrival ? (flight.departure || {}) : (flight.arrival || {});
    const movementAirline = movement.airline || other.airline || {};
    const otherAirport = other.airport || {};
    const revised = movement.revisedTime || movement.predictedTime || movement.scheduledTime || {};
    const at = stampOf(revised), scheduled = stampOf(movement.scheduledTime);
    const out = normalizeFlight({
      flight: flight.number || flight.flight || '',
      airline: movementAirline.iata || movementAirline.icao || '',
      destination: otherAirport.name || otherAirport.iata || '',
      airport: otherAirport.iata || '',
      gate: movement.gate || movement.terminal || '',
      belt: movement.baggageBelt || movement.baggageBeltName || movement.baggageClaim || '',
      time: readableTime(revised.local || revised.utc || revised),
      at: at,
      status: readableStatus(ctx ? ruledStatus(flight, ctx) : flight.status),
      held: HELD_WORDS.test(String(flight.status || '').replace(/[\s_-]+/g, '').toLowerCase()),
      newTime: at != null && scheduled != null && at > scheduled + 60000
    });
    // v24292 - read with the rules: the row and its rules, out of sight (no
    // copy or save carries them), for the 20 s draw of the TV (restatus)
    if (ctx) {
      try { Object.defineProperty(out, '_stSrc', { value: { flight: flight, ctx: ctx }, configurable: true, writable: true, enumerable: false }); } catch (error) {}
    }
    return out;
  }

  // v24292 - ONE STATUS PER ROW, ON THE DRAW OF THE TV. Its status is the
  // stamp of the row read at a moment (or the rules at that moment), so a
  // row read with the rules (normalizeOperationalFlight, _stSrc) is read
  // again at the clock of the brain on each 20 s draw of the player
  // (studio-player.js): a TV turns a status at its time with no new read of
  // the list, as the board beside it does on its own redraw. Its hold (held,
  // newTime) does not move with the clock, and a row read without the rules
  // is left as it is. Returns how many rows turned.
  function restatus(rows) {
    let turned = 0;
    for (const row of (Array.isArray(rows) ? rows : [])) {
      const src = row && row._stSrc;
      if (!src || !src.ctx || !src.ctx.S) continue;
      let now;
      try { now = typeof src.ctx.S.now === 'function' ? src.ctx.S.now() : Date.now(); } catch (error) { now = Date.now(); }
      const word = readableStatus(ruledStatus(src.flight, Object.assign({}, src.ctx, { now: now })));
      if (word !== row.status) { row.status = word; turned += 1; }
    }
    return turned;
  }

  // ── WHAT A TV LISTS (v24237) ────────────────────────────────────────────
  // The rows of a Studio design on a TV, as the boards keep them
  // (fids-core.js): sorted by their time, and a row leaves as it leaves the
  // boards. A departures or arrivals list keeps a row half an hour past its
  // time (BOARD_TRAIL_MIN), and one the airport still calls boarding, final
  // call, gate closed or delayed an hour (BOARDING_HOLD_MIN, DELAY_HOLD_MIN).
  // A gate keeps its flight ten minutes past its time (GATE_GRACE_MIN), or
  // the hour for those words; a flight gone from the gate (departed, or
  // cancelled or diverted and past its time) is off it, so the gate shows
  // its next flight. A belt lists the arrivals from an hour ahead to 45
  // minutes past (BIDS_WINDOW_AHEAD_MS, BIDS_WINDOW_TRAIL_MS). A row with no
  // time is kept, at the end, as the boards keep it.
  // v24291 - held by the word of the airport only (heldRow): a Delayed the
  // status rules worked out from a new time leaves 30 minutes past that time
  // on a list and 10 on a gate, as on the boards. And a gate keeps a Delayed
  // that has a new time only the 10 minutes past it (the boards: the new
  // time plus GATE_GRACE_MIN); the hour is for a Delayed with no new time.
  const TV_WINDOWS = Object.freeze({
    board: Object.freeze({ trail: 30, hold: 60, ahead: 0 }),
    gate: Object.freeze({ trail: 10, hold: 60, ahead: 0 }),
    belt: Object.freeze({ trail: 45, hold: 45, ahead: 60 })
  });
  // the statuses a flight is held by, as readableStatus writes them
  const HOLDING = Object.freeze(['boarding', 'final', 'gateclosed', 'delayed'].map(readableStatus));
  // whether its status holds a row past its time: a holding word on screen,
  // and the word of the airport (held, from normalizeOperationalFlight; a row
  // from elsewhere carries none and is read by its word, as before)
  function heldRow(f, kind) {
    if (HOLDING.indexOf(f.status) === -1 || f.held === false) return false;
    return !(kind === 'gate' && f.status === 'Delayed' && f.newTime === true);
  }
  function tvRows(flights, kind, nowMs) {
    const w = TV_WINDOWS[kind] || TV_WINDOWS.board;
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    return (Array.isArray(flights) ? flights : []).map(function (flight, index) { return { flight: flight, index: index }; })
      .filter(function (entry) {
        const f = entry.flight || {};
        const at = Number.isFinite(f.at) ? f.at : null;
        if (kind === 'gate' && f.status === 'Departed') return false;
        if (at == null) return true;
        if (kind === 'gate' && (f.status === 'Cancelled' || f.status === 'Diverted') && at < now) return false;
        if (w.ahead && at > now + w.ahead * 60000) return false;
        const past = (now - at) / 60000;
        if (past <= w.trail) return true;
        return heldRow(f, kind) && past <= w.hold;
      })
      .sort(function (a, b) {
        const left = Number.isFinite(a.flight.at) ? a.flight.at : null;
        const right = Number.isFinite(b.flight.at) ? b.flight.at : null;
        if (left == null && right == null) return a.index - b.index;
        if (left == null) return 1;
        if (right == null) return -1;
        return left - right || a.index - b.index;
      })
      .map(function (entry) { return entry.flight; });
  }

  // A gate or belt as the Screens list writes it and as a feed writes it:
  // 4, 04 and gate 4 are the same gate; A4 and a4 the same.
  function placeKey(value) {
    return String(value == null ? '' : value).trim().toUpperCase().replace(/^(GATE|PORTE|BELT|CAROUSEL)\s*/, '').replace(/\s+/g, '').replace(/^([A-Z]*)0+(?=\d)/, '$1');
  }
  function samePlace(a, b) {
    const left = placeKey(a);
    return !!left && left === placeKey(b);
  }

  // ── THE WEATHER OF A TV (v24237) ────────────────────────────────────────
  // MET Norway's reading, as the site's /wxcurrent hands it to the boards
  // (worker-entry.js; fids-core.js _fetchMetWx), put into a Studio weather:
  // whole degrees in the airport's unit (BoardStrings.tempUnit) and the store
  // key of its words. WMO_KEY is the WMO half of fids-core.js TIO_KEY
  // (tests/studio-on-tvs.test.js keeps them equal).
  const WMO_KEY = Object.freeze({
    0: 'wxClear', 1: 'wxMostlyClear', 2: 'wxPartlyCloudy', 3: 'wxCloudy',
    45: 'wxFog', 48: 'wxRimeFog',
    51: 'wxLightDrizzle', 53: 'wxDrizzle', 55: 'wxHeavyDrizzle',
    56: 'wxFzDrizzle', 57: 'wxHvyFzDrizzle',
    61: 'wxLightRain', 63: 'wxRain', 65: 'wxHeavyRain',
    66: 'wxFzRain', 67: 'wxHvyFzRain',
    71: 'wxLightSnow', 73: 'wxSnow', 75: 'wxHeavySnow',
    77: 'wxSnowGrains',
    80: 'wxLightShowers', 81: 'wxShowers', 82: 'wxHeavyShowers',
    85: 'wxSnowShowers', 86: 'wxHvySnowShowers',
    95: 'wxThunderstorm', 96: 'wxThunderHail', 99: 'wxHvyThunderstorm'
  });
  function metWeather(answer, unit) {
    const current = answer && !answer.error && answer.current;
    if (!current || typeof current.temperature_2m !== 'number') return null;
    const celsius = Math.round(current.temperature_2m);
    const fahrenheit = unit === 'F';
    return {
      temperature: fahrenheit ? Math.round(celsius * 9 / 5 + 32) : celsius,
      unit: fahrenheit ? 'F' : 'C',
      key: Object.prototype.hasOwnProperty.call(WMO_KEY, current.weather_code) ? WMO_KEY[current.weather_code] : '',
      code: current.weather_code
    };
  }

  // v24237 — whether the sun is down at a place at a moment: its height
  // under the horizon past the edge of its disc and the bending of the air
  // (-0.833 degrees), from the sun's place in the sky by the almanac's short
  // formulas (good to a minute or two of sunrise and sunset). The weather's
  // icon takes its night form by it, as the boards' card does.
  function sunDown(lat, lon, ms) {
    const la = Number(lat), lo = Number(lon), at = Number(ms);
    if (!Number.isFinite(la) || !Number.isFinite(lo) || !Number.isFinite(at)) return false;
    const rad = Math.PI / 180;
    const d = at / 86400000 - 10957.5;                       // days from 2000-01-01 12:00 UTC
    const g = (357.529 + 0.98560028 * d) * rad;              // the sun's mean anomaly
    const q = 280.459 + 0.98564736 * d;                      // its mean longitude
    const ecl = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad;
    const tilt = (23.439 - 0.00000036 * d) * rad;
    const ra = Math.atan2(Math.cos(tilt) * Math.sin(ecl), Math.cos(ecl));
    const dec = Math.asin(Math.sin(tilt) * Math.sin(ecl));
    const sidereal = ((280.46061837 + 360.98564736629 * d + lo) % 360) * rad;
    const hour = sidereal - ra;
    const height = Math.asin(Math.sin(la * rad) * Math.sin(dec) + Math.cos(la * rad) * Math.cos(dec) * Math.cos(hour)) / rad;
    return height < -0.833;
  }

  function previewAdapter(airport) {
    const iata = String(airport && airport.iata || previewAirport).toUpperCase();
    return {
      id: 'preview',
      mode: 'preview',
      async flights(direction) { return exampleRows(iata, direction); },
      async weather() { return exampleWeather(iata, airport && airport.timezone); },
      async health() { return { ok: true, source: 'preview', checkedAt: new Date().toISOString() }; }
    };
  }

  function legacyReadOnlyAdapter(browserWindow) {
    const source = browserWindow || {};
    return {
      id: 'legacy-read-only',
      mode: 'read-only',
      async flights(direction) {
        const values = direction === 'arrivals' ? source.flightsArr : source.flightsDep;
        return Array.isArray(values) ? values.map(normalizeFlight) : [];
      },
      async weather() { return clone(source.currentWeather || source.weatherData || null); },
      async health() { return { ok: true, source: 'legacy-read-only', checkedAt: new Date().toISOString() }; }
    };
  }

  // A ROW THE BOARDS AND THE PHONE APP KEEP OFF IS OFF THE LIVE LIST HERE TOO.
  // The standing rule: a flight no passenger looks for (cargo, courier,
  // private, positioning) is on no screen. The live list of the player and
  // of the editor mapped every row the router returned: on 2026-11-18 it held
  // G6 6175 and BBQ 2211A at Miami, the callsign rows and twenty rows of
  // cargo airlines among the arrivals of Chicago. It now asks what the phone
  // app asks (app.html adbToCard), of the same objects:
  //   - a codeshare duplicate (the operating flight has its own row);
  //   - the code list and the name words of the boards, which reach a page
  //     through js/shared-names.js (FIDS_SHARED_OFF_BOARD and
  //     FIDS_SHARED_OFF_BOARD_NAMES): the code at the top of the row, the
  //     carrier of the flight number, or the airline the feed named for it;
  //   - the row rule, fidsRowOffBoard of js/feed-router.js, the one function
  //     the boards and the app ask. Whether anybody names the airline of the
  //     row is read off the boards' table of names in the same file
  //     (FIDS_SHARED_AIRLINE) and the name the feed gives; a page without
  //     the table does not say, and the rule then takes no row off for that.
  // scope is the page (globalThis): a page that loaded neither file lists
  // its rows as before. tests/rows-off-board.test.js holds the three screens
  // to the same answer on the rows of that morning.
  function rowOffEveryScreen(flight, mode, home, list, scope) {
    const page = scope || {};
    const f = flight || {};
    if (String(f.codeshareStatus || '').toLowerCase() === 'iscodeshared') return true;
    const up = function (value) { return String(value == null ? '' : value).trim().toUpperCase(); };
    const number = up(f.number).replace(/\s+/g, '');
    const prefix = (number.match(/^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])(?=\d)/) || [])[0] || number.replace(/[0-9].*/, '');
    const top = f.airline || {};
    const leg = ((mode === 'arr' ? f.arrival : f.departure) || {}).airline || {};
    const legIata = up(leg.iata), legIcao = up(leg.icao);
    const ownLeg = !!prefix && (prefix === legIata || prefix === legIcao);
    let feedCode = up(top.iata), feedName = String(top.name || '').trim();
    if (!(feedCode && feedName) && ownLeg) { feedCode = feedCode || legIata || legIcao; feedName = feedName || String(leg.name || '').trim(); }
    const offCodes = Array.isArray(page.FIDS_SHARED_OFF_BOARD) ? page.FIDS_SHARED_OFF_BOARD : [];
    const offNames = Array.isArray(page.FIDS_SHARED_OFF_BOARD_NAMES) ? page.FIDS_SHARED_OFF_BOARD_NAMES : [];
    if ([up(top.iata), feedCode, prefix].some(function (code) { return code && offCodes.indexOf(code) >= 0; })) return true;
    const low = feedName.toLowerCase();
    if (low && offNames.some(function (word) { return low.indexOf(word) >= 0; })) return true;
    const names = page.FIDS_SHARED_AIRLINE;
    let named;
    if (names && typeof names === 'object') {
      const codes = [up(top.iata), feedCode, prefix];
      named = codes.some(function (code) { return code && !!names[code]; }) || (!!feedName && codes.indexOf(feedName.toUpperCase()) < 0);
    }
    return typeof page.fidsRowOffBoard === 'function' && !!page.fidsRowOffBoard(f, mode, home, named, list);
  }

  function operationalReadOnlyAdapter(routerFetch, airport, scope) {
    if (typeof routerFetch !== 'function') throw new Error('The airport flight router is unavailable.');
    const context = airport || {};
    const page = scope || (typeof globalThis !== 'undefined' ? globalThis : {});
    let lastHealth = { ok: true, source: 'operational-read-only', fallback: false, checkedAt: null };
    return {
      id: 'operational-read-only',
      mode: 'read-only',
      async flights(direction) {
        const requestedDirection = direction === 'arrivals' ? 'arrivals' : 'departures';
        try {
          const data = await routerFetch(context.iata || '', requestedDirection === 'arrivals' ? 'Arrival' : 'Departure'); // i18n-ok: data
          const values = requestedDirection === 'arrivals' ? data && data.arrivals : data && data.departures;
          if (!Array.isArray(values)) throw new Error('The airport flight router returned an invalid response.');
          lastHealth = { ok: true, source: 'operational-read-only', fallback: false, count: values.length, checkedAt: new Date().toISOString() };
          const mode = requestedDirection === 'arrivals' ? 'arr' : 'dep';
          // v24291 - the status rules of the boards, when the page has them
          const ctx = statusRules(page, values, mode);
          return values.filter(function (flight) { return !rowOffEveryScreen(flight, mode, context.iata || '', values, page); })
            .map(function (flight) { return normalizeOperationalFlight(flight, requestedDirection, ctx); });
        } catch (error) {
          lastHealth = { ok: false, source: 'operational-read-only', fallback: false, reason: error && error.message || 'Airport data unavailable.', checkedAt: new Date().toISOString() }; // i18n-ok: debug
          throw error;
        }
      },
      async weather() { return null; },
      async health() { return clone(lastHealth); }
    };
  }

  function fallbackAdapter(primary, fallback) {
    const backup = fallback || previewAdapter();
    let lastHealth = { ok: true, source: 'pilot-pending', fallback: false, checkedAt: null };
    async function request(method, args) {
      try {
        const value = await primary[method].apply(primary, args || []);
        const health = typeof primary.health === 'function' ? await primary.health() : {};
        lastHealth = Object.assign({ ok: true, source: primary.id, fallback: false, checkedAt: new Date().toISOString() }, health || {});
        return value;
      } catch (error) {
        const value = await backup[method].apply(backup, args || []);
        lastHealth = {
          ok: false,
          source: backup.id,
          primarySource: primary.id,
          fallback: true,
          reason: error && error.message || 'Airport data unavailable.', // i18n-ok: debug
          checkedAt: new Date().toISOString()
        };
        return value;
      }
    }
    return {
      id: 'pilot-read-only',
      mode: 'pilot',
      flights(direction) { return request('flights', [direction]); },
      weather() { return request('weather'); },
      async health() { return clone(lastHealth); }
    };
  }

  function httpAdapter(fetchFunction, airport, endpoints) {
    if (typeof fetchFunction !== 'function') throw new Error('A fetch function is required.');
    const context = airport || {};
    const routes = Object.assign({ flights: '/api/studio/flights', weather: '/api/studio/weather', health: '/api/studio/health' }, endpoints || {});
    async function request(route, params) {
      const query = new URLSearchParams(Object.assign({ airport: context.iata || '' }, params || {}));
      const response = await fetchFunction(route + '?' + query.toString(), { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('Studio data request failed with ' + response.status + '.');
      return response.json();
    }
    return {
      id: 'airport-http',
      mode: 'live',
      async flights(direction) { const data = await request(routes.flights, { direction: direction || 'departures' }); return (Array.isArray(data) ? data : data.flights || []).map(normalizeFlight); },
      async weather() { return request(routes.weather); },
      async health() { return request(routes.health); }
    };
  }

  function choose(options) {
    const settings = options || {};
    if (settings.airport && settings.airport.iata) previewAirport = String(settings.airport.iata).toUpperCase();
    if (settings.mode === 'pilot') {
      let primary;
      try {
        primary = operationalReadOnlyAdapter(settings.routerFetch, settings.airport, settings.scope);
      } catch (error) {
        primary = {
          id: 'operational-read-only',
          async flights() { throw error; },
          async weather() { throw error; }
        };
      }
      return fallbackAdapter(primary, previewAdapter(settings.airport));
    }
    if (settings.mode === 'live' && settings.fetchFunction) return httpAdapter(settings.fetchFunction, settings.airport, settings.endpoints);
    if (settings.mode === 'legacy' && settings.browserWindow) return legacyReadOnlyAdapter(settings.browserWindow);
    return previewAdapter(settings.airport);
  }

  return {
    PREVIEW_FLIGHTS,
    readableTime,
    readableStatus,
    stampOf,
    tvRows,
    placeKey,
    samePlace,
    WMO_KEY,
    metWeather,
    sunDown,
    normalizeFlight,
    normalizeOperationalFlight,
    restatus,
    rowOffEveryScreen,
    previewAdapter,
    legacyReadOnlyAdapter,
    operationalReadOnlyAdapter,
    fallbackAdapter,
    httpAdapter,
    choose
  };
});
