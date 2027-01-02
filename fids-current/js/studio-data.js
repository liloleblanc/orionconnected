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
    return typeof said === 'string' ? asName(said) : code;
  }
  // a name kept in capitals, written as a name is
  function asName(said) {
    return said.toLowerCase().replace(/(^|-d'|[\s\-(./])(mc)?(\p{L})/gu, function (all, before, mac, letter) { return before + (mac ? 'Mc' : '') + letter.toUpperCase(); })
      .replace(/([\s-])(Of|De|La)(?=[\s-])/g, function (all, before, word) { return before + word.toLowerCase(); });
  }
  function exampleRows(iata, direction) {
    const table = exampleTable();
    if (!table) return [];
    return table.of(iata)[direction === 'arrivals' ? 'arr' : 'dep'].map(function (one) {
      const row = { flight: one.airline + ' ' + one.number, airline: one.airline, city: cityName(one.far), airport: one.far, gate: one.gate, belt: one.belt, time: readableTime('T' + one.time), status: readableStatus(one.status) };
      delete row[direction === 'arrivals' ? 'gate' : 'belt'];
      return exampleFacts(row, one, exampleZone(iata), direction);
    });
  }
  // v24307 - THE CLOCK OF THE EXAMPLES. They leave around ten past ten
  // (BoardStrings.DEMO_CLOCK), so the rules of one flight are asked at that
  // moment of today at the airport, not at the hour of the person who draws.
  function exampleZone(iata) { const rules = flightRules(); return rules && rules.zoneOf(iata) || 'UTC'; }
  function wallOf(ms, timezone) {
    const words = root.BoardStrings || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./board-strings.js') : null);
    const read = words ? /^(\d{1,2}):(\d{2})/.exec(words.time(ms, null, timezone || 'UTC', { clock24: true })) : null;
    return read ? read[1].padStart(2, '0') + ':' + read[2] : '';
  }
  function exampleNow(timezone) {
    const day = new Date();
    const at = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 10, 10);
    const wall = wallOf(at, timezone).split(':');
    let ahead = wall.length === 2 ? Number(wall[0]) * 60 + Number(wall[1]) - 610 : 0;
    if (ahead > 720) ahead -= 1440; else if (ahead < -720) ahead += 1440;
    return at - ahead * 60000;
  }
  // an example as a row of the boards: one.min minutes from ten past ten, and
  // one.late minutes after that when it is late. (No hour of landing: few
  // airports say one, and an example promises nothing their TV will not show)
  function exampleFacts(row, one, timezone, direction) {
    const at = exampleNow(timezone) + one.min * 60000, late = one.late ? at + one.late * 60000 : 0;
    return keepFacts(row, { flight: row.flight.replace(/\s+/g, ''), airline: row.airline, time: wallOf(at, timezone), upd: late ? wallOf(late, timezone) : null,
      gate: (direction === 'arrivals' ? '' : row.gate) || '—', _sortTs: at, _revTs: late || null, _feedAcCode: one.aircraft || '', _aircraftCode: one.aircraft || '',
      _actualDepTime: null, _actualArrTime: null, _stInferred: false, _locIata: row.airport, _arrSchedLocal: null });
  }
  // v24310 - the arrival that brings the aeroplane of an example, for the
  // pieces that show it: one of the examples of the same airline, from the same
  // place where there is one, put at the gate just before boarding could begin
  // (an aeroplane is made ready in 20 minutes, js/studio-flight.js). It is late
  // with a flight that is late.
  function exampleComing(iata, flight) {
    const table = exampleTable(), rules = flightRules(), own = flight && flight._facts, zone = exampleZone(iata);
    if (!table || !rules || !own || !own.gate || own.gate === '—') return [];
    const list = table.of(iata).arr.filter(function (one) { return one.airline === flight.airline; });
    const one = list.find(function (item) { return item.far === flight.airport; }) || list[0];
    if (!one) return [];
    const now = exampleNow(zone), late = own._revTs && own._revTs > own._sortTs ? own._revTs - own._sortTs : 0;
    const at = Math.round((own._sortTs - now) / 60000) - rules.boardingLeadMins(own._feedAcCode) - 22, status = readableStatus(late ? 'delayed' : at <= 0 ? 'arrived' : 'ontime');
    const row = { flight: one.airline + ' ' + one.number, airline: one.airline, city: cityName(one.far), airport: one.far, gate: own.gate, belt: '', time: readableTime('T' + wallOf(now + at * 60000, zone)), status: status };
    exampleFacts(row, { min: at, late: late / 60000, aircraft: '' }, zone, 'departures');
    row._facts._actualArrTime = !late && at <= 0 ? new Date(row._facts._sortTs).toISOString() : null;
    return [row];
  }

  // THE MOMENTS OF A SCREEN, TO LOOK AT ("Only to look" under the picture of
  // the Studio): the example flight of the airport in one of them. For a gate,
  // the names of js/studio-flight.js MOMENTS; for a belt, bags or none. The
  // rows given back are examples like the others, and nothing keeps them.
  //   departs: minutes from boarding to the moment that is looked at
  const MOMENT_EXAMPLES = Object.freeze({
    waiting: { boards: 25, status: 'ontime' }, countdown: { boards: 8, status: 'ontime' }, boarding: { boards: -4, status: 'boarding' },
    final: { leaves: 12, status: 'final' }, closed: { leaves: 6, status: 'gateclosed' }, delayed: { boards: 30, late: 45, status: 'delayed' },
    cancelled: { boards: 25, status: 'cancelled' }
  });
  function exampleMoment(iata, name) {
    const table = exampleTable(), rules = flightRules();
    if (!table || !rules || !Object.prototype.hasOwnProperty.call(MOMENT_EXAMPLES, name)) return [];
    const list = table.of(iata), want = MOMENT_EXAMPLES[name];
    const one = list.dep.find(function (flight) { return flight.airline === list.airline && flight.gate === list.gate && flight.aircraft; }) || list.dep.find(function (flight) { return flight.aircraft; }) || list.dep[0];
    if (!one) return [];
    const to = want.leaves !== undefined ? want.leaves : want.boards + rules.boardingLeadMins(one.aircraft);
    const zone = exampleZone(iata), now = exampleNow(zone);
    const shown = Object.assign({}, one, { min: to - (want.late || 0), late: want.late || 0 });
    const row = { flight: one.airline + ' ' + one.number, airline: one.airline, city: cityName(one.far), airport: one.far, gate: one.gate,
      time: readableTime('T' + wallOf(now + to * 60000, zone)), status: readableStatus(want.status) };
    return [exampleFacts(row, shown, zone, 'departures')];
  }
  // what stands there before the first answer is in: the list of the airport
  // the Studio was opened for last (choose)
  const PREVIEW_FLIGHTS = Object.freeze({
    get departures() { return exampleRows(previewAirport, 'departures'); },
    get arrivals() { return exampleRows(previewAirport, 'arrivals'); }
  });
  // the rules of the gate boards for one flight (js/studio-flight.js), loaded
  // before this file by the Studio and the player
  function flightRules() {
    if (root.OrionStudioFlight) return root.OrionStudioFlight;
    return typeof module === 'object' && module.exports && typeof require === 'function' ? require('./studio-flight.js') : null;
  }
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
  // v24297 - a feed's word for no belt (Boston's feed sends "None") is no
  // belt, as on the boards (fids-core.js mapADB)
  const NO_BELT = /^\s*(none|null|undefined|n\/?a|tba|tbd|-+|—+)?\s*$/i;

  function normalizeOperationalFlight(value, direction, ctx) {
    const flight = value || {};
    const arrival = direction === 'arrivals';
    const movement = arrival ? (flight.arrival || {}) : (flight.departure || {});
    const other = arrival ? (flight.departure || {}) : (flight.arrival || {});
    const movementAirline = movement.airline || other.airline || {};
    const otherAirport = other.airport || {};
    const revised = movement.revisedTime || movement.predictedTime || movement.scheduledTime || {};
    const at = stampOf(revised), scheduled = stampOf(movement.scheduledTime);
    const belt = movement.baggageBelt || movement.baggageBeltName || movement.baggageClaim || '';
    const out = normalizeFlight({
      flight: flight.number || flight.flight || '',
      airline: movementAirline.iata || movementAirline.icao || '',
      destination: otherAirport.name || otherAirport.iata || '',
      airport: otherAirport.iata || '',
      gate: movement.gate || movement.terminal || '',
      belt: NO_BELT.test(String(belt)) ? '' : belt,
      time: readableTime(revised.local || revised.utc || revised),
      at: at,
      status: readableStatus(ctx ? ruledStatus(flight, ctx) : flight.status),
      held: HELD_WORDS.test(String(flight.status || '').replace(/[\s_-]+/g, '').toLowerCase()),
      newTime: at != null && scheduled != null && at > scheduled + 60000
    });
    keepFacts(out, boardRow(flight, direction));
    // v24292 - read with the rules: the row and its rules, out of sight (no
    // copy or save carries them), for the 20 s draw of the TV (restatus)
    if (ctx) {
      try { Object.defineProperty(out, '_stSrc', { value: { flight: flight, ctx: ctx }, configurable: true, writable: true, enumerable: false }); } catch (error) {}
    }
    return out;
  }

  // v24307 - WHAT ONE PIECE OF A SCREEN NEEDS TO KNOW OF ITS FLIGHT. The rows
  // of a Studio screen are lists of five words (flight, city, gate or belt,
  // time, status), which every part reads by place. A piece that prints one
  // fact alone needs more: the airline and the airport as codes, the
  // scheduled time and the new one, both as moments, and the aircraft type,
  // for the boarding time. They ride out of sight, on the flight (_facts) and
  // on its row (facts): no list is longer, no copy or save carries them.
  function hide(on, name, value) {
    try { Object.defineProperty(on, name, { value: value, configurable: true, writable: true, enumerable: false }); } catch (error) {}
    return on;
  }
  function keepFacts(flight, board) { return hide(flight, '_facts', board); }
  // The flight as a row of the boards, field for field as fids-core.js mapADB
  // reads it: a new time counts when it is more than five minutes from the
  // schedule, and the type is the one the feed gave, with the two rules for
  // Porter (no jet at Billy Bishop; the 2000s are its Dash 8 flights).
  function boardRow(value, direction) {
    const flight = value || {}, arrival = direction === 'arrivals';
    const leg = (arrival ? flight.arrival : flight.departure) || {}, far = (arrival ? flight.departure : flight.arrival) || {};
    const said = function (time) { return time && typeof time === 'object' ? time.local || time.utc || '' : ''; };
    const hhmm = function (text) { const m = String(text || '').match(/(\d{2}):(\d{2})/); return m ? m[1] + ':' + m[2] : null; };
    const up = function (text) { return String(text == null ? '' : text).trim().toUpperCase(); };
    const number = up(flight.number || flight.flight).replace(/\s+/g, '');
    const prefix = (number.match(/^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])(?=\d)/) || [])[0] || '';
    const airline = prefix || up((leg.airline || {}).iata || (far.airline || {}).iata || (flight.airline || {}).iata);
    const planned = said(leg.scheduledTime), sched = planned ? adbTs(planned) : null;
    const fresh = said(leg.runwayTime) || said(leg.predictedTime) || said(leg.revisedTime);
    const rev = fresh && sched ? nearestDayTs(adbTs(fresh), sched) : null;
    const plane = flight.aircraft || {}, other = up((far.airport || {}).iata);
    let type = String(plane.model || plane.iataCode || plane.iata || '');
    if (airline === 'PD') {
      const rules = flightRules();
      if ((other === 'YTZ' || up((leg.airport || {}).iata) === 'YTZ') && type && !/dash|dh|q400|de havilland/i.test(type)) type = 'DHC-8-400';
      if (!type && rules) type = rules.porterSeriesEquipment(number) || '';
    }
    return { flight: number, airline: airline, time: hhmm(planned), upd: rev && Math.abs(rev - sched) > 5 * 60000 ? hhmm(fresh) : null,
      gate: leg.gate || '—', _sortTs: sched || null, _revTs: rev || null, _feedAcCode: type, _aircraftCode: type,
      _actualDepTime: said((flight.departure || {}).runwayTime) || flight._pushDepUp || null, _actualArrTime: said((flight.arrival || {}).runwayTime) || null,
      _pushStatus: flight._pushStatus || null, _stInferred: statusInferred(flight, String(flight.status || '')), _locIata: other,
      // v24310 - when a departure lands where it goes, on the clock there, only
      // where the feed says it (fids-core.js mapADB reads the same)
      _arrSchedLocal: !arrival && far.scheduledTime && typeof far.scheduledTime === 'object' && far.scheduledTime.local || null,
      // v24308 - the gate it left, where our server saw it move (fids-core.js fidsGateMoveSource)
      _gtSrc: !arrival && flight._gt && typeof flight._gt === 'object' && !Array.isArray(flight._gt) ? flight._gt : null };
  }
  // its status is the one on screen now (restatus turns it with the clock)
  function boardNow(flight) {
    return flight && flight._facts ? Object.assign({}, flight._facts, { status: String(flight.status || '').replace(/[\s_-]+/g, '').toLowerCase(), city: placeName(flight) }) : null;
  }
  // the city of a flight as the boards name it, else as the feed writes it,
  // never a code
  function placeName(f) {
    const code = String(f.airport || '').trim().toUpperCase(), known = code ? cityName(code) : '';
    const written = String(f.city || '').replace(/\s*\([A-Z0-9]{3,4}\)\s*$/, '').trim();
    return known && known !== code ? known : written && written.toUpperCase() !== code && !/^[A-Z0-9]{3,4}$/.test(written) ? written : '';
  }
  // The flights of a list as rows of the boards: made when the first of them is
  // asked for, and once. A TV looks at its rows every second (studio-player.js)
  // and reads the facts of one flight, so nothing is made for the others.
  function boardList(flights) {
    let made = null;
    return function () { return made || (made = (Array.isArray(flights) ? flights : []).map(boardNow).filter(Boolean)); };
  }
  // The row of a screen with the facts of its flight out of sight on it.
  // others: the arrivals of the airport, for the aeroplane that comes in (a
  // list, or the boardList that all the rows of a screen share). leaving: its
  // departures, the same way (v24310): which of them could take that aeroplane.
  function withFacts(row, flight, others, leaving) {
    const arrivals = typeof others === 'function' ? others : boardList(others), departures = typeof leaving === 'function' ? leaving : boardList(leaving);
    let facts = null;
    try {
      Object.defineProperty(row, 'facts', { configurable: true, enumerable: false, get: function () { return facts || (facts = factsOf(flight || {}, arrivals, departures)); } });
    } catch (error) {}
    return row;
  }
  function factsOf(f, arrivals, departures) {
    return { airline: f.airline || '', code: String(f.airport || '').trim().toUpperCase(), board: boardNow(f), city: placeName(f),
      get arrivals() { return arrivals(); }, get departures() { return departures(); } };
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


  // ── v24297 — MONCTON: THE BELTS OF THE BOARDS ───────────────────────────
  // Moncton's own feed gives no belt, so a Studio TV at Moncton printed a
  // dash for every arrival, and a Studio belt TV set to belt 1 or 2 listed
  // nothing (a feed that falls back to another source even printed belts 3
  // and 4 the airport does not have). The boards and the phone deal the belt
  // themselves (fids-core.js _yqmBeltPass, app.html yqmBeltPass): belt 2, or
  // belt 1 when two flights would share belt 2 (decision of 2026-10-12). The
  // Studio now runs the same pass on Moncton arrivals (decision of
  // 2026-12-26), with the copies below of the boards' own code, token for
  // token (tests/studio-yqm-belts.test.js holds them to fids-core.js), over
  // the rows the boards would list (their 3 h trail and lookahead), the
  // arrivals the worker remembered (window._yqmRemembered, which
  // feed-router.js sets) and the belts already frozen in this browser, under
  // a key of its own (studio_yqm_belts_v1). Every other airport and every
  // other field of a row are as before.
  var YQM_BELT_MAIN = '2';

  var YQM_BELT_OVERFLOW = '1';

  var YQM_BELT_MEMO_HRS = 30;

  var YQM_BELT_SHARE_MS = 20 * 60000;

  var BIDS_WINDOW_TRAIL_MS = 45 * 60000;

  const DEPART_TRAIL_HRS = 3;

  function adbTs(str) { if(!str)return null; return new Date(str.replace(' ','T')).getTime(); }

  function nearestDayTs(ts, refTs) {
    if (!ts || !refTs) return ts;
    var d = ts - refTs;
    if (Math.abs(d) <= 12 * 3600000) return ts;
    return ts - Math.round(d / 86400000) * 86400000;
  }
  // the day of a moment at the airport, as fids-core.js fidsLocalDateKey
  // writes it (2026-12-26), from the one store of dates (board-strings.js
  // isoDay, whose digits no language decides); an unknown zone gives the
  // UTC day, as the boards do
  function localDateKey(ts, timeZone) {
    const words = root.BoardStrings || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./board-strings.js') : null);
    let key = '';
    try { key = words && typeof words.isoDay === 'function' ? words.isoDay(new Date(ts || Date.now()), timeZone || 'UTC') : ''; } catch (error) { key = ''; }
    return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : new Date(ts || Date.now()).toISOString().slice(0, 10);
  }
  function b5LandedTs(f) {
    var a = f && f._actualArrTime;
    if (!a) return 0;
    if (typeof a === 'number') return a;
    var t = (typeof adbTs === 'function') ? adbTs(String(a)) : Date.parse(String(a));
    return isFinite(t) ? t : 0;
  }
  function yqmBagTs(f) {
    var a = 0;
    try { a = b5LandedTs(f); } catch (e) { a = 0; }
    return (a > 0) ? a
         : (typeof f._revTs === 'number' && f._revTs > 0) ? f._revTs
         : (typeof f._sortTs === 'number' && f._sortTs > 0) ? f._sortTs : 0;
  }
  function yqmLanded(f) {
    if (!f) return false;
    try { if (b5LandedTs(f) > 0) return true; } catch (e) {}
    return f._stInferred !== true && /^(arrived|landed)$/.test(String(f.status || '').replace(/[\s_-]+/g, '').toLowerCase());
  }
  function yqmFlightDay(f, tz) {
    var day = '';
    try {
      day = (typeof localDateKey === 'function') ? localDateKey(f._sortTs, tz || 'America/Moncton')
          : new Date(f._sortTs).toISOString().slice(0, 10);
    } catch (e) { day = String(f._sortTs || ''); }
    return String(f.flight || '') + '|' + day;
  }
  function yqmAssignBelts(rows, o) {
    try {
      if (!Array.isArray(rows) || !rows.some(function (f) { return f && f._yqmBelt; })) return rows;
      o = o || {};
      var dur = (typeof BIDS_WINDOW_TRAIL_MS === 'number' && BIDS_WINDOW_TRAIL_MS > 0) ? BIDS_WINDOW_TRAIL_MS : 45 * 60000;
      var share = (typeof YQM_BELT_SHARE_MS === 'number' && YQM_BELT_SHARE_MS > 0) ? Math.min(YQM_BELT_SHARE_MS, dur) : dur;
      var span = function (intl) { return intl ? dur : share; };
      var now = (typeof o.now === 'number' && o.now > 0) ? o.now : 0;
      var memo = (now && o.memo && typeof o.memo === 'object') ? o.memo : null;
      var isBelt = function (b) { return b === YQM_BELT_MAIN || b === YQM_BELT_OVERFLOW; };
      var noBags = function (f) { return /cancel|divert/i.test(String((f && f.status) || '')); };
      var held = Object.create(null);
      held[YQM_BELT_MAIN] = [];
      held[YQM_BELT_OVERFLOW] = [];
      var busyUntil = function (belt, t, len) {
        var until = 0;
        held[belt].forEach(function (w) { if (w[0] < t + len && w[1] > t && w[1] > until) until = w[1]; });
        return until;
      };
      var seen = Object.create(null), all = [];
      rows.forEach(function (f) {
        if (!f) return;
        seen[yqmFlightDay(f, o.tz)] = true;
        all.push({ f: f, listed: true });
      });
      (Array.isArray(o.kept) ? o.kept : []).forEach(function (f) {
        if (!f || !f._yqmBelt) return;
        var k = yqmFlightDay(f, o.tz);
        if (seen[k]) return;
        seen[k] = true;
        all.push({ f: f, listed: false });
      });
      var groups = [], byKey = Object.create(null);
      all.forEach(function (e) {
        var f = e.f, t = yqmBagTs(f);
        if (!f._yqmBelt) {
          if (held[f._belt] && t && !noBags(f)) held[f._belt].push([t, t + dur]);
          return;
        }
        if (e.listed) f._belt = YQM_BELT_MAIN;
        if (!t || noBags(f)) return;
        var k = (f._locIata || f.origin || '') + '|' + (f._sortTs || t);
        var g = byKey[k];
        if (!g) { g = byKey[k] = { t: t, rows: [], keys: [], intl: false, landed: false, fixed: null }; groups.push(g); }
        g.rows.push(e);
        g.keys.push(yqmFlightDay(f, o.tz));
        if (f._yqmBelt === 'intl') g.intl = true;
        if (yqmLanded(f)) g.landed = true;
        if (t < g.t) g.t = t;
      });
      if (memo) {
        Object.keys(memo).forEach(function (k) {
          var m = memo[k];
          if (!m || !isBelt(m.b) || !(m.t > 0) || now - m.t > YQM_BELT_MEMO_HRS * 3600000) delete memo[k];
        });
        groups.forEach(function (g) {
          var begun = g.landed || g.t <= now;
          g.keys.forEach(function (k) {
            if (!memo[k]) return;
            if (!begun) { delete memo[k]; return; }       // revised into the future, not down: thawed
            if (!g.fixed) g.fixed = memo[k].b;
          });
        });
        Object.keys(memo).forEach(function (k) {
          if (!seen[k]) held[memo[k].b].push([memo[k].t, memo[k].t + span(memo[k].i === 1)]);
        });
      }
      groups.forEach(function (g) { if (g.fixed) { g.belt = g.fixed; held[g.belt].push([g.t, g.t + span(g.intl)]); } });
      groups.forEach(function (g) { if (!g.fixed && g.intl) { g.belt = YQM_BELT_MAIN; held[g.belt].push([g.t, g.t + dur]); } });
      groups.filter(function (g) { return !g.fixed && !g.intl; })
        .sort(function (a, b) { return a.t - b.t; })
        .forEach(function (g) {
          var main = busyUntil(YQM_BELT_MAIN, g.t, share), over = busyUntil(YQM_BELT_OVERFLOW, g.t, share);
          g.belt = !main ? YQM_BELT_MAIN : (!over ? YQM_BELT_OVERFLOW : (over < main ? YQM_BELT_OVERFLOW : YQM_BELT_MAIN));
          held[g.belt].push([g.t, g.t + share]);
        });
      groups.forEach(function (g) {
        g.rows.forEach(function (e) { if (e.listed) e.f._belt = g.belt; });
        if (memo && (g.fixed || g.landed || g.t <= now)) {
          g.keys.forEach(function (k) { memo[k] = g.intl ? { b: g.belt, t: g.t, i: 1 } : { b: g.belt, t: g.t }; });
        }
      });
    } catch (e) {}
    return rows;
  }
  // one row per flight and day, the latest revision of the airport (AC2040Z
  // over AC2040), as the boards keep it before the pass
  function collapseRevisions(list, tz) {
    try {
      if (!Array.isArray(list) || list.length < 2) return list;
      var groups = Object.create(null), order = [], i;
      for (i = 0; i < list.length; i++) {
        var f = list[i];
        var m = String((f && f.flight) || '').match(/^([A-Z]{2,3})\s?(\d{1,4})([A-Z])?$/);
        if (!m) { order.push({ solo: f }); continue; }
        var day = '';
        try {
          day = (typeof localDateKey === 'function' && f._sortTs)
            ? localDateKey(f._sortTs, tz || 'UTC') : String(f._sortTs || i);
        } catch (e) { day = String(f._sortTs || i); }
        var key = m[1] + '|' + m[2] + '|' + day;
        if (!groups[key]) { groups[key] = []; order.push({ key: key }); }
        groups[key].push({ f: f, base: m[1] + m[2], suffix: m[3] || '' });
      }
      var out = [];
      for (i = 0; i < order.length; i++) {
        if (order[i].solo) { out.push(order[i].solo); continue; }
        var g = groups[order[i].key];
        if (!g) continue;
        groups[order[i].key] = null;                       // emit each group once
        if (g.length === 1) { out.push(g[0].f); continue; }
        var suffixed = false;
        for (var k = 0; k < g.length; k++) if (g[k].suffix) { suffixed = true; break; }
        if (!suffixed) { for (k = 0; k < g.length; k++) out.push(g[k].f); continue; }
        g.sort(function (a, b) { return (b.suffix || '').localeCompare(a.suffix || ''); });
        var win = g[0];
        try {
          win.f._revisionRaw = win.f.flight;               // 'AC2040Z'
          win.f._revision = win.suffix;                    // 'Z' — the 26th change
          win.f._revisionsCollapsed = g.length - 1;
          win.f.flight = win.base;                         // 'AC2040' — what the passenger holds
        } catch (e) {}
        out.push(win.f);
      }
      return out;
    } catch (e) { return list; }
  }
  var EXPLICIT_STATUS = /^(cancelled|canceled|cancelleduncertain|canceleduncertain|diverted|arrived|landed|enroute|approaching|active|departed|boarding|gateclosed|final|finalcall|delayed|early)$/;

  function statusInferred(f, st) {
    var raw = String((f && f.status) || '').replace(/[\s_-]+/g, '').toLowerCase();
    if (EXPLICIT_STATUS.test(raw)) return false;
    var s = String(st || '');
    if (!/^(landed|arrived|departed|boarding|final|gateclosed)$/.test(s)) return false;
    var leg = /^(landed|arrived)$/.test(s) ? (f && f.arrival) : (f && f.departure);
    if (leg && leg.runwayTime && (leg.runwayTime.local || leg.runwayTime.utc)) return false;
    return true;
  }
  function busyCount(depRaw, arrRaw) {
    var nowTs = Date.now(), horizon = 12 * 3600000, n = 0;
    function scan(list, mode) {
      for (var i = 0; i < (list || []).length; i++) {
        var f = list[i] || {};
        var side = mode === 'dep' ? f.departure : f.arrival;
        var sL = side && side.scheduledTime && (side.scheduledTime.local || side.scheduledTime.utc);
        if (!sL) continue;
        var ts = adbTs(sL);
        if (!ts) continue;
        if (nowTs - ts > DEPART_TRAIL_HRS * 3600000) continue;
        if (ts - nowTs > horizon) continue;
        n++;
      }
    }
    scan(depRaw && depRaw.departures, 'dep');
    scan(arrRaw && arrRaw.arrivals, 'arr');
    return n;
  }
  function lookaheadHrs(n) { return n < 20 ? 24 : n < 50 ? 18 : 12; }
  // v24308 - the same count from the rows of a screen (boardRow has the
  // schedule of each as a moment): how far ahead a board of the airport lists
  function hoursAhead(departures, arrivals) {
    const now = Date.now();
    return lookaheadHrs((departures || []).concat(arrivals || []).filter(function (flight) {
      const at = flight && flight._facts && flight._facts._sortTs;
      return !!at && now - at <= DEPART_TRAIL_HRS * 3600000 && at - now <= 12 * 3600000;
    }).length);
  }
  const YQM_INTL_CARRIERS = ['TS', 'WG'];
  const YQM_CA_FALLBACK = ['YYZ', 'YTZ', 'YUL', 'YVR', 'YYC', 'YEG', 'YOW', 'YQM', 'YHZ', 'YQB', 'YWG',
    'YYJ', 'YSJ', 'YYT', 'YFC', 'YYG', 'YQT', 'YQY', 'YDF', 'YQX', 'YYR', 'YYY',
    'YXE', 'YXS', 'YXU', 'YZF', 'YZR', 'YHM', 'YKF', 'YAM', 'YSB', 'YYB', 'YPQ',
    'YZT', 'YYF', 'YXT', 'YPR', 'YYD', 'YDQ', 'YKA', 'KM8'];
  // which kind of Moncton arrival, as mapADB marks it (app.html
  // yqmBeltKind): a sun-charter carrier (TS, WG) or an origin outside
  // Canada clears customs; a Canadian origin is one of these codes or any
  // code of three that starts with Y
  function yqmBeltKind(airline, loc) {
    if (YQM_INTL_CARRIERS.indexOf(airline) >= 0) return 'intl';
    const ca = !!loc && (YQM_CA_FALLBACK.indexOf(loc) >= 0 || /^Y[A-Z0-9]{2}$/i.test(loc));
    return ca ? 'dom' : 'intl';
  }
  // the row the boards hold for a flight, from the answer (the fields of
  // mapADB the pass reads); it never writes to the flight
  function yqmBeltRow(flight, code) {
    const f = flight || {}, leg = f.arrival || {}, far = (f.departure || {}).airport || {};
    const up = function (value) { return String(value == null ? '' : value).trim().toUpperCase(); };
    const at = function (t) { return t && (t.local || t.utc) || null; };
    const sL = at(leg.scheduledTime), sched = sL ? adbTs(sL) : null;
    const upd = at(leg.runwayTime) || at(leg.predictedTime) || at(leg.revisedTime);
    const number = up(f.number).replace(/\s+/g, '');
    const prefix = (number.match(/^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])(?=\d)/) || [])[0] || '';
    const loc = up(far.iata || String(far.icao || '').slice(1)).split(',')[0].trim();
    return { flight: number, _sortTs: sched, _revTs: upd && sched ? nearestDayTs(adbTs(upd), sched) : null, status: code,
      _stInferred: statusInferred(f, code), _actualArrTime: at(leg.runwayTime), _locIata: loc, origin: String(far.name || ''),
      _yqmBelt: yqmBeltKind(prefix || up((f.airline || {}).iata || (leg.airline || {}).iata), loc), _belt: YQM_BELT_MAIN };
  }
  const YQM_BELT_STORE = 'studio_yqm_belts_v1';
  // values: the flights of the list, rows off every screen out; rows: their
  // Studio rows, in the same order; raw: the whole answer; dep: the last
  // departures answer (how far ahead the boards list, _fidsSetLookahead)
  function yqmBeltPass(values, rows, ctx, page, raw, dep, tz) {
    const now = Date.now(), zone = tz || 'America/Moncton';
    const la = lookaheadHrs(busyCount({ departures: Array.isArray(dep) ? dep : [] }, { arrivals: raw }));
    const inCut = function (r, trailHrs) { return !!r._sortTs && (now - r._sortTs <= trailHrs * 3600000 || (!!r._revTs && now - r._revTs <= 60 * 60000)) && r._sortTs - now <= la * 3600000; };
    const codeOf = function (f, c) { return c ? ruledStatus(f, c) : f.status; };
    const listed = [];
    values.forEach(function (f, i) {
      const r = yqmBeltRow(f, codeOf(f, ctx));
      rows[i].belt = '';
      if (inCut(r, DEPART_TRAIL_HRS)) listed.push({ r: r, i: i });
    });
    const rem = page && page._yqmRemembered;
    const keptRaw = rem && String(rem.ap || '').toUpperCase() === 'YQM' && Array.isArray(rem.arrivals) ? rem.arrivals : [];
    const keptCtx = statusRules(page, keptRaw, 'arr');
    const kept = collapseRevisions(keptRaw.filter(function (f) { return !rowOffEveryScreen(f, 'arr', 'YQM', keptRaw, page); })
      .map(function (f) { return yqmBeltRow(f, codeOf(f, keptCtx)); }).filter(function (r) { return inCut(r, 30); }), zone);
    const store = page && page.localStorage;
    let memo = {}, saved = '';
    try { const s = store ? store.getItem(YQM_BELT_STORE) : null, p = s ? JSON.parse(s) : null; if (p && typeof p === 'object' && !Array.isArray(p)) { memo = p; saved = s; } } catch (error) {}
    const passRows = collapseRevisions(listed.map(function (e) { return e.r; }), zone);
    yqmAssignBelts(passRows, { kept: kept, now: now, memo: memo, tz: zone });
    // a revision the boards fold into a later one (AC2040 under AC2040Z) is
    // the same flight: it shows the belt of the row that stands for it
    const stands = new Set(passRows), latest = Object.create(null);
    passRows.forEach(function (r) { if (r._revisionRaw) latest[r.flight + '|' + localDateKey(r._sortTs, zone)] = r; });
    listed.forEach(function (e) {
      let r = e.r;
      if (!stands.has(r)) {
        const m = String(r.flight || '').match(/^([A-Z]{2,3})\s?(\d{1,4})([A-Z])?$/);
        r = m ? latest[m[1] + m[2] + '|' + localDateKey(r._sortTs, zone)] : null;
      }
      if (r && r._yqmBelt && r._belt) rows[e.i].belt = r._belt;
    });
    try { const s = JSON.stringify(memo); if (store && s !== saved) store.setItem(YQM_BELT_STORE, s); } catch (error) {}
    return rows;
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

  // v24308 - whether it is dark at an airport now, for the photo of its city:
  // where it stands is in the table of the boards (js/airport-coords.js); at a
  // place that is not in it, it is day
  function darkAt(iata, ms) {
    const table = root.AIRPORT_COORDS, code = String(iata || '').toUpperCase();
    const at = table && Object.prototype.hasOwnProperty.call(table, code) ? table[code] : null;
    return !!at && sunDown(at.lat != null ? at.lat : at[0], at.lon != null ? at.lon : at[1], Number.isFinite(ms) ? ms : Date.now());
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
    let lastDepartures = null;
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
          if (mode === 'dep') lastDepartures = values;
          const shown = values.filter(function (flight) { return !rowOffEveryScreen(flight, mode, context.iata || '', values, page); });
          const rows = shown.map(function (flight) { return normalizeOperationalFlight(flight, requestedDirection, ctx); });
          if (mode === 'arr' && String(context.iata || '').toUpperCase() === 'YQM') yqmBeltPass(shown, rows, ctx, page, values, lastDepartures, context.timezone);
          return rows;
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
    exampleNow,
    exampleMoment,
    exampleComing,
    exampleWeather,
    MOMENT_EXAMPLES,
    boardRow,
    withFacts,
    boardList,
    readableTime,
    readableStatus,
    stampOf,
    tvRows,
    placeKey,
    samePlace,
    WMO_KEY,
    cityName,
    asName,
    metWeather,
    sunDown,
    darkAt,
    hoursAhead,
    normalizeFlight,
    normalizeOperationalFlight,
    restatus,
    rowOffEveryScreen,
    yqmBeltPass,
    localDateKey,
    previewAdapter,
    legacyReadOnlyAdapter,
    operationalReadOnlyAdapter,
    fallbackAdapter,
    httpAdapter,
    choose
  };
});
