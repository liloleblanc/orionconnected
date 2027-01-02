(function (root, factory) {
  const schema = root && root.OrionStudioSchema || (typeof require === 'function' ? require('./studio-schema.js') : null);
  // The one store for passenger words (board-strings.js), loaded before this
  // file by the player and the Studio. docs/BOARD-LANGUAGES.md.
  const strings = root && root.BoardStrings || (typeof require === 'function' ? require('./board-strings.js') : null);
  // The page itself (window; globalThis under node): the tables of the
  // boards that js/shared-names.js puts on it are read off it as a row is
  // drawn (AIRLINES, below).
  // The colours and the light of an airport's logo, as the flight list has
  // them (js/airport-colours.js), loaded before this file too.
  const colours = root && root.OrionAirportColours || (typeof require === 'function' ? require('./airport-colours.js') : null);
  // the rules of the gate boards for one flight (js/studio-flight.js), too
  const flight = root && root.OrionStudioFlight || (typeof require === 'function' ? require('./studio-flight.js') : null);
  // and the photos of the cities (js/studio-city.js, v24308)
  const city = root && root.OrionStudioCity || (typeof require === 'function' ? require('./studio-city.js') : null);
  // the aeroplane of a flight: its name, its picture, which arrival brings it
  // (js/studio-aircraft.js, v24310)
  const aircraft = root && root.OrionStudioAircraft || (typeof require === 'function' ? require('./studio-aircraft.js') : null);
  const api = factory(schema, strings, root, colours, flight, city, aircraft);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioRender = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Schema, Strings, page, Colours, Flight, City, Aircraft) {
  'use strict';

  // ── PASSENGER WORDS ─────────────────────────────────────────────────────
  // v23970 — every word a Studio screen shows comes from the store, in the
  // language the player is showing (context.language). Statuses travel as
  // the canonical English codes studio-data.js writes (the scene rules
  // compare them) and are put into words only here, at the last moment.
  function langOf(context) {
    const l = context && context.language;
    return Strings && Strings.isLang(l) ? l : 'en';
  }
  function T(key, context) { return Strings ? Strings.bs(key, langOf(context)) : ''; }
  // The airport in the language on screen: where the boards have its name in
  // nine languages (apHdr and its code) and the design has that same airport,
  // a French screen writes it in French. Any other name stays as it is.
  function airportSaid(context) {
    const name = context.airport.name || '';
    const key = name && Strings ? Strings.keyForEnglish(name, 'apHdr' + context.airport.iata) : '';
    if (key) return T(key, context);
    return name || TF('airportNamed', context, { IATA: context.airport.iata });
  }
  // v23995 — the weather's condition in the canvas's language: the store's
  // weather word (a key the data names, or the store entry whose English the
  // data's condition is). An unknown condition shows nothing, never the
  // feed's English ('Clear' on a French canvas).
  function wxWord(weather, context) {
    if (!weather || !Strings) return '';
    if (weather.key && Strings.entry(weather.key)) return T(weather.key, context);
    const k = Strings.keyForEnglish(weather.condition, 'wx');
    return k ? T(k, context) : '';
  }
  // ── THE WEATHER ICON (v24237) ───────────────────────────────────────────
  // The boards' own icon for the sky beside its word, named from the
  // reading's WMO code as fids-core.js _wmoAnimIcon names it, and its night
  // form where there is one (_wxAnimIcon) when the reading says the sun is
  // down (studio-player.js: the sun at that place, now). The files are the
  // boards' still flat set (logos/weather/night-flat/, fids-core.js
  // _WX_NIGHT_DIR): drawn for a dark ground and never moving. The set the
  // boards' card names (logos/weather/flat/) turns and breathes and is lemon
  // and blue as a file; the card makes it white and still before drawing it
  // (_wxWhiteStill), and an <img> could not, so it is not used here: colour
  // that moves is for a status, never decoration. A reading with no code
  // (the editor's sample) takes the code of its words (studio-data.js
  // WMO_KEY, the WMO half of TIO_KEY); one with neither draws no icon, and
  // an icon that does not load hides itself.
  const WX_ICON_DIR = '/logos/weather/night-flat/';
  const WX_NIGHT_FORM = Object.freeze({ 'clear-day': 'clear-night', 'partly-cloudy-day': 'partly-cloudy-night', 'thunderstorms-day-rain': 'thunderstorms-rain' });
  function wmoIcon(code) {
    const c = Number(code);
    if (!Number.isInteger(c) || c < 0 || c > 99) return '';
    if (c === 0 || c === 1) return 'clear-day';
    if (c === 2) return 'partly-cloudy-day';
    if (c === 3) return 'overcast';
    if (c === 45 || c === 48) return 'fog';
    if (c >= 51 && c <= 55) return 'drizzle';
    if (c === 56 || c === 57 || c === 66 || c === 67) return 'sleet';
    if (c === 61 || c === 63 || c === 80 || c === 81) return 'rain';
    if (c === 65 || c === 82) return 'extreme-rain';
    if (c === 71 || c === 73 || c === 77 || c === 85) return 'snow';
    if (c === 75 || c === 86) return 'extreme-snow';
    if (c >= 95) return 'thunderstorms-day-rain';
    return 'cloudy';
  }
  function wxCodeOf(weather) {
    if (weather.code !== undefined && weather.code !== null && weather.code !== '' && Number.isInteger(Number(weather.code))) return Number(weather.code);
    const table = page && page.OrionStudioData && page.OrionStudioData.WMO_KEY;
    const key = weather.key || (Strings && weather.condition ? Strings.keyForEnglish(weather.condition, 'wx') : '');
    if (!table || !key) return null;
    const code = Object.keys(table).find(function (wmo) { return table[wmo] === key; });
    return code === undefined ? null : Number(code);
  }
  function wxIconName(weather) {
    if (!weather) return '';
    const code = wxCodeOf(weather);
    const name = code == null ? '' : wmoIcon(code);
    return name && weather.night === true && WX_NIGHT_FORM[name] ? WX_NIGHT_FORM[name] : name;
  }
  function wxIconHTML(weather) {
    const name = wxIconName(weather);
    return name ? '<img class="wx-icon" src="' + WX_ICON_DIR + name + '.svg" alt="" onerror="this.style.visibility=\'hidden\'">' : '';
  }
  function TU(key, context) {
    const l = langOf(context);
    // (v24335: a title that staff want as it is written)
    return context.asWritten ? T(key, context) : T(key, context).toLocaleUpperCase(Strings ? Strings.META[l].intl : 'en');
  }
  function TF(key, context, fields) { return Strings ? Strings.fill(T(key, context), fields, true) : ''; }
  // v24237 — Expected, Landed (v24120: down, not yet at the gate) and Early
  // have their own words; on a TV (strictWords) a status the store has no
  // word for is not drawn at all, never in the feed's English.
  const STATUS_KEYS = Object.freeze({
    'On time': 'stOnTime', 'En route': 'stEnRoute', 'Boarding': 'stBoarding', 'Final call': 'stFinalCall',
    'Gate closed': 'stGateClosed', 'Departed': 'stDeparted', 'Arrived': 'stArrived', 'Delayed': 'stDelayed',
    'Cancelled': 'stCancelled', 'Diverted': 'stDiverted', 'Scheduled': 'stScheduled', 'Expected': 'stExpected',
    'Landed': 'stLanded', 'Early': 'appStEarly'
  });
  function statusText(status, context) {
    const key = Object.prototype.hasOwnProperty.call(STATUS_KEYS, status) ? STATUS_KEYS[status] : '';
    if (key) return T(key, context);
    return context && context.strictWords ? '' : String(status == null ? '' : status);
  }
  // A row's time ('5:30 AM' or '17:30') in the language's own clock.
  function displayTime(value, context) {
    const minutes = timeToMinutes(value);
    if (minutes == null || !Strings) return String(value == null ? '' : value);
    const hhmm = String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
    return Strings.clockText(hhmm, langOf(context));
  }

  const TRANSLATED_TITLES = Object.freeze({
    en: 'Departures', fr: 'Départs', ar: 'المغادرات', es: 'Salidas', de: 'Abflüge',
    it: 'Partenze', pt: 'Partidas', zh: '出发', ja: '出発'
  });

  // ── AIRLINES: THE TABLES OF THE BOARDS ──────────────────────────────────
  // A Studio row prints the name the boards print for its airline, beside the
  // art the row of the board draws, or nothing of that airline at all: never
  // its bare code. The Studio kept a table of its own (15 carriers) and asked
  // for art by the code of the flight, so any other carrier printed its code
  // twice, as its name and in its logo cell (9K, KG and VL on 2026-11-30).
  // Both now come from js/shared-names.js, which the Studio and the player
  // load before this file:
  //   - FIDS_SHARED_AIRLINE is fids-core.js AIRLINE_NAME, whole;
  //   - FIDS_SHARED_TILE is its IATA_TO_TILE_ICAO and FIDS_SHARED_EMBLEM its
  //     IATA_TO_EMBLEM: the art of the row of the board, the tile first, as
  //     the phone app reads them (app.html tileOf).
  // tests/airline-names-every-row.test.js and tests/companion-app.test.js
  // hold those copies equal to fids-core.js, and tests/studio-render.test.js
  // draws a row for every code of AIRLINE_NAME. A page without the file
  // names no airline and draws no art.
  function ownValue(table, key) {
    return table && typeof table === 'object' && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
  }

  // The carrier of a flight number as studio-data.js reads it for the live
  // list (rowOffEveryScreen): two or three letters, or a letter and a digit
  // either way round (F8, 9K), before the digits of the number, with or
  // without a space between; or that code alone.
  function airlineCode(flightNumber) {
    const number = String(flightNumber == null ? '' : flightNumber).trim().toUpperCase().replace(/\s+/g, '');
    const designator = number.match(/^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])(?=\d|$)/);
    return designator ? designator[1] : '';
  }

  function airlineFromFlight(flightNumber) {
    const code = airlineCode(flightNumber);
    const name = code && page ? ownValue(page.FIDS_SHARED_AIRLINE, code) : undefined;
    return { code: code, name: typeof name === 'string' ? name.trim() : '' };
  }

  // v24329 - ANOTHER LOGO FOR AN AIRLINE, given by the airport for all of its
  // screens (context.kit): `worn` is that of the picture that is being drawn, set
  // as its drawing begins (wearing), so that no two places of one screen have two
  // logos of one airline. And what of a kit can be drawn.
  let worn = null;
  function kitOf(raw) {
    const its = raw && typeof raw === 'object' ? raw : {}, out = { airport: safePicture(its.airport) ? its.airport : '', whites: {}, airlines: {} };
    Object.keys(its.whites || {}).slice(0, Schema.KIT.whites).forEach(function (src) { if (safePicture(src) && safePicture(its.whites[src])) out.whites[src] = its.whites[src]; });
    Object.keys(its.airlines || {}).slice(0, Schema.KIT.airlines).forEach(function (code) {
      const given = its.airlines[code] || {}, kept = {};
      Schema.KIT.cuts.forEach(function (cut) { if (safePicture(given[cut])) kept[cut] = given[cut]; });
      if (/^[A-Z0-9]{2,3}$/.test(code) && Object.keys(kept).length) out.airlines[code] = kept;
    });
    return out;
  }
  function wearing(context) {
    const kit = context && context.kit;
    worn = kit && kit.airlines || null;
    return kit && kit.airport && !context.brandLogo ? Object.assign({}, context, { brandLogo: kit.airport }) : context;
  }
  function wornBy(code) { return worn && ownValue(worn, code) || {}; }
  // the two cuts of its lettering, [dark, white], and its sign: with a lettering
  // of its own the sign we have would be that of the logo before
  function wordmarkOf(code) {
    const own = wornBy(code), word = page && ownValue(page.FIDS_SHARED_WORDMARK, code);
    return own.name || own.nameWhite ? [own.name || null, own.nameWhite || null] : Array.isArray(word) ? word : null;
  }
  function emblemOf(code) {
    const own = wornBy(code);
    if (own.square || own.name || own.nameWhite) return own.square || '';
    return page && ownValue(page.FIDS_SHARED_EMBLEM, code) || '';
  }
  // (for the window of these logos: the one we have, or the one the airport gave)
  function airlineLogoOf(code, cut, kit) {
    const before = worn;
    worn = kit && kit.airlines || null;
    try { return cut === 'square' ? airlineArt(code) : (wordmarkOf(code) || [])[cut === 'name' ? 0 : 1] || ''; } finally { worn = before; }
  }
  function airlineArt(code) {
    if (code && wornBy(code).square) return wornBy(code).square;
    if (!code || !page) return '';
    const tile = ownValue(page.FIDS_SHARED_TILE, code);
    if (typeof tile === 'string' && tile) return tile;
    const emblem = ownValue(page.FIDS_SHARED_EMBLEM, code);
    return typeof emblem === 'string' ? emblem : '';
  }

  // A carrier with no art leaves its square empty, and art that does not
  // load hides itself: the name beside it says whose flight it is.
  // a picture the airport gave that does not come gives way to ours, and only
  // then to nothing: who flies is never lost for a picture
  function orOurs(code, cut) {
    const ours = wornBy(code)[cut] ? airlineLogoOf(code, cut, null) : '';
    return (ours ? ' data-ours="' + escapeHTML(ours) + '"' : '') + ' onerror="' + (ours ? 'if(this.dataset.ours){this.src=this.dataset.ours;delete this.dataset.ours}else ' : '') + 'this.style.visibility=\'hidden\'"';
  }
  // (where the name can stand in its place, css .no-art, it does)
  function orItsName(code, cut) {
    const ours = wornBy(code)[cut] ? airlineLogoOf(code, cut, null) : '';
    return (ours ? ' data-ours="' + escapeHTML(ours) + '"' : '') + ' onerror="' + (ours ? 'if(this.dataset.ours){this.src=this.dataset.ours;delete this.dataset.ours}else ' : '') + 'this.parentNode.className+=\' no-art\'"';
  }
  function airlineLogoHTML(code) {
    const art = airlineArt(code);
    if (!art) return '<span class="fx-logo"></span>';
    return '<span class="fx-logo"><img src="' + escapeHTML(art) + '" alt=""' + orOurs(code, 'square') + '></span>';
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character];
    });
  }

  function firstRow(context, direction) {
    const rows = context.rows && context.rows[direction] || [];
    return rows[0] || ['—', '—', '—', '—', '—'];
  }

  function tokenValues(context) {
    const departure = firstRow(context, 'departures');
    const arrival = firstRow(context, 'arrivals');
    const weather = context.weather || {};
    return {
      'airport.iata': context.airport.iata,
      'airport.name': airportSaid(context),
      'airport.host': context.airport.siteHost || '',
      'time': context.clock.time,
      'date': context.clock.date,
      'language': String(context.language || 'en').toUpperCase(),
      'language.next': context.nextLanguage || String(context.language || 'en').toUpperCase(),
      'flight.flight': departure[0],
      // v24238 — the airline's name as the boards print it (never its bare
      // code: blank when the boards have no name for it), and the gate: the
      // TV's own on a gate screen, else the next departure's. Two of the
      // retired Template Designer's placeholders, kept.
      'flight.airline': airlineFromFlight(departure[0]).name,
      'gate': context.gate || (departure[2] && departure[2] !== '—' ? departure[2] : ''),
      'flight.city': departure[1],
      // (v24332: the city alone, without the letters of its airport)
      'flight.place': String(departure[1]).split(' (')[0],
      'flight.gate': departure[2],
      'flight.time': displayTime(departure[3], context),
      'flight.status': saidNow(departure, context).value,
      'arrival.flight': arrival[0],
      'arrival.city': arrival[1],
      'arrival.belt': arrival[2],
      'arrival.time': displayTime(arrival[3], context),
      'arrival.status': statusText(arrival[4], context),
      'weather.temp': weather.temperature != null ? weather.temperature + '°' + (weather.unit || 'C') : '—',
      'weather.condition': wxWord(weather, context) || '—',
      'list.page': context.textAt ? listPageSaid(context) : ''
    };
  }

  function resolveTokens(text, context) {
    const values = tokenValues(context);
    const resolved = String(text == null ? '' : text).replace(/\{([a-z.]+)\}/gi, function (match, key) {
      return Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match;
    });
    return escapeHTML(resolved).replace(/\n/g, '<br>');
  }

  function tokenReference() {
    return ['airport.iata', 'airport.name', 'time', 'date', 'language', 'flight.flight', 'flight.airline', 'flight.city',
      'flight.gate', 'flight.time', 'flight.status', 'gate', 'arrival.flight', 'arrival.belt', 'weather.temp', 'weather.condition'];
  }

  // which parts take the Surface setting: the tables and the gate panel have
  // it as their ground, words and a clock get one behind them. The others are
  // drawn with their own; the setting is not offered for them (studio.js)
  const SURFACED = ['flight-table', 'claim-table', 'gate-flight', 'text', 'clock', 'flight-piece', 'head-piece'];
  function takesSurface(type) { return SURFACED.indexOf(type) !== -1; }
  // (v24310: the colour of the airline is written on the part, moduleHTML;
  // with no colour to show, its ground is the dark one)
  function surfaceClass(module, context) {
    const surface = module.props && module.props.surface;
    if (surface === 'glass') return ' mod-surface-glass';
    if (surface === Schema.AIRLINE_COLOUR && context && context.airlineGround) return ' mod-surface-own';
    if (surface === 'solid' || surface === Schema.AIRLINE_COLOUR) return ' mod-surface-solid';
    return '';
  }

  function statusClass(status) {
    if (status === 'Cancelled' || status === 'Diverted') return 'status-bad';
    if (status === 'Delayed' || status === 'Gate closed') return 'status-warn';
    // v23968 — Scheduled and Expected are the airport's neutral words: the
    // row's own ink, as on the departures board (fids-v2.js), not the on-time
    // green, which would say what the airport did not.
    if (status === 'Scheduled' || status === 'Expected') return 'status-plain';
    return 'status-good';
  }

  function timeToMinutes(value) {
    const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})\s*([AP]M)?$/i);
    if (!match) return null;
    let hour = Number(match[1]) % 12;
    if (match[3] && match[3].toUpperCase() === 'PM') hour += 12;
    if (!match[3]) hour = Number(match[1]);
    return hour * 60 + Number(match[2]);
  }

  function rowSceneClass(context, status) {
    if (context.scene === 'delay' && (status === 'Delayed' || status === 'Cancelled')) return ' row-alert';
    if (context.scene === 'highlight' && status === 'Boarding') return ' row-focus';
    return '';
  }

  // The header's own title when staff typed none: the gate on a gate
  // screen, baggage claim on a belt screen, departures on the others.
  function defaultTitle(context) {
    if (context.family === 'gids') {
      const row = firstRow(context, 'departures');
      const gate = context.gate || (row[2] && row[2] !== '—' ? row[2] : '');
      return T('gateWord', context) + (gate ? ' ' + gate : '');
    }
    if (context.family === 'bids') return T('greetBags', context);
    return TRANSLATED_TITLES[langOf(context)] || '';
  }

  function headerContent(module, context) {
    const title = module.props.title
      ? typed(module, 'title', context)
      : escapeHTML(defaultTitle(context));
    const airportName = module.props.brandName
      ? typed(module, 'brandName', context)
      : escapeHTML(airportSaid(context));
    // (a drawn logo may have no size of its own, and would stand on the name: it gets
    // the height it may have)
    const logo = module.props.panel === 'dark' && whiteFor(context.brandLogo, context, true) || context.brandLogo;
    const brandLogo = logo
      ? '<img class="fx-brand-logo" src="' + escapeHTML(logo) + '" alt=""' + (/\.svg(\?|$)/i.test(logo) ? ' style="height:' + (boxOf(module, context).h * 0.7).toFixed(2) + 'cqw"' : '') + '>'
      : '<span class="fx-orbit"></span>';
    return '<div class="fx-header"><div class="fx-motif"><i></i><i></i><i></i><i></i><i></i></div>' +
      '<div class="fx-brand' + (module.props.panel === 'dark' ? ' is-dark' : '') + '">' + brandLogo + '<b data-fit>' + airportName + '</b></div>' +
      '<div class="fx-headright" data-fit><div class="fx-clock">' + escapeHTML(context.clock.time) + '</div>' +
      '<div class="fx-title">' + title + '<span class="fx-plane">✈</span></div>' +
      // the data badge (PREVIEW, READ-ONLY FLIGHTS) is the operator's, not a word for passengers
      '<div class="fx-headmeta">' + escapeHTML(context.clock.date) + ' · ' + escapeHTML(String(context.language).toUpperCase()) + '</div></div></div>';
  }

  const TABLE_COLUMNS = Object.freeze([
    // v24237 — the fixed columns in design pixels of the canvas (--dp,
    // css/studio-modules.css): the logo's 52, the airline's 170 (its name on
    // two lines where it needs them, Fluggesellschaft whole above the two);
    // the status the widest of the rest (EMBARQUEMENT whole at the row's size)
    { key: 'logo', track: 'calc(52 * var(--dp))', label: function () { return ''; } },
    // (words: the words of the store it is, for studio-apart.js)
    { key: 'airline', track: 'calc(170 * var(--dp))', words: function () { return 'colAirline'; }, label: function (arrivals, context) { return T('colAirline', context); } },
    { key: 'destination', track: '1.8fr', words: function (arrivals) { return arrivals ? 'colFrom' : 'colTo'; }, label: function (arrivals, context) { return T(arrivals ? 'colFrom' : 'colTo', context); } },
    { key: 'flight', track: '1fr', words: function () { return 'colFlight'; }, label: function (arrivals, context) { return T('colFlight', context); } },
    { key: 'gate', track: '1.1fr', words: function (arrivals) { return arrivals ? 'colBelt' : 'gateWord'; }, label: function (arrivals, context) { return T(arrivals ? 'colBelt' : 'gateWord', context); } },
    { key: 'time', track: '.9fr', words: function () { return 'colTime'; }, label: function (arrivals, context) { return T('colTime', context); } },
    { key: 'status', track: '1.9fr', words: function () { return 'colStatus'; }, label: function (arrivals, context) { return T('colStatus', context); } }
  ]);

  // v24237 — a cell's words break between them onto a second line of the
  // row; a flight number, a gate or belt, a time and a name with a hyphen
  // never break
  // (css/studio-modules.css). What is still too long for its column is made
  // smaller (data-fit, fitText), never an ellipsis, and the whole column
  // with it (data-fit-group: one size per column, as the boards draw every
  // time of a list one size, tests/board-time-one-size.test.js)
  function tableCell(key, row, context, group) {
    const airline = airlineFromFlight(row[0]);
    const fields = { logo: 'flight', airline: 'flight', destination: 'city', flight: 'flight', gate: 'gate', time: 'time', status: 'status' };
    const field = ' data-field="' + (fields[key] || 'flight') + '" data-fit' + (group ? ' data-fit-group="' + escapeHTML(group + ':' + key) + '"' : '');
    switch (key) {
      case 'logo': return airlineLogoHTML(airline.code);
      case 'airline': return '<span class="fx-airline"' + field + '>' + escapeHTML(airline.name) + '</span>';
      case 'destination': return '<span' + field + '>' + wholeNames(String(row[1]).replace(/\s*\([A-Z]{3}\)$/, '')) + '</span>';
      case 'flight': return '<span' + field + '>' + escapeHTML(row[0]) + '</span>';
      case 'gate': return '<span class="fx-gate"' + field + '>' + escapeHTML(row[2]) + '</span>';
      case 'time': return '<span' + field + '>' + escapeHTML(displayTime(row[3], context)) + '</span>';
      default: return '<span class="' + statusClass(row[4]) + '"' + field + '>' + escapeHTML(statusText(row[4], context)) + '</span>';
    }
  }

  // v24310 - LARGE LETTERS (props.big). The letters of a list are one size
  // whatever its box: made for the lists of the boards, and small across a
  // whole screen. With large letters they take their size from the box: a share
  // of the height of a row, as far as the names still stand in their columns.
  // The rows are cards then, with the screen seen between and under them, and
  // the page is said in the line of the heads, over no flight.
  const BIG_TRACKS = Object.freeze({ airline: 1.45, destination: 1.5, flight: 0.98, gate: 0.66, time: 0.95, status: 1.45 });
  function bigTable(module, context, columns, perPage) {
    const room = listRoom(module, context), head = Math.min(0.075 * room.h, 0.05 * room.w, 3.4), gap = 0.01 * room.h;
    const row = (room.h - head) / perPage - gap, logo = columns.some(function (column) { return column.key === 'logo'; });
    const parts = columns.reduce(function (all, column) { return all + (BIG_TRACKS[column.key] || 0); }, 0) || 1;
    const between = Math.max(1, 0.011 * room.w), side = 0.016 * room.w, mark = logo ? Math.min(0.68 * row, 0.085 * room.w) : 0;
    const part = (room.w - 2 * side - mark - between * (columns.length - 1)) / parts;
    const at = function (size) { return size.toFixed(3) + 'cqw'; };
    return {
      grid: 'grid-template-columns:' + columns.map(function (column) { return column.key === 'logo' ? at(mark) : 'minmax(0,' + BIG_TRACKS[column.key] + 'fr)'; }).join(' ') + ';',
      style: ' style="--fx-row:' + at(Math.max(1, Math.min(0.48 * row, 0.205 * part))) + ';--fx-mark:' + at(mark) + ';--fx-head:' + at(head) + ';--fx-gap:' + at(gap) + ';--fx-between:' + at(between) + ';--fx-side:' + at(side) + '"'
    };
  }

  // v24314 - A ROW THAT STAFF LAID OUT (props.row, studio-schema.js rowOf): each
  // fact of the flight in its place of the row, its letters as high as that
  // place. The colours are chosen for the row and always read on it: words that
  // would be lost on their ground are white or dark (inkOn), and a status keeps
  // the colour of what it says. ownRow: the row, or null for the columns.
  const ROW_GROUNDS = Object.freeze(['#0e2236', '#12293f']);
  const ROW_SIGN = Object.freeze({ 'status-good': '#39d98f', 'status-warn': '#f9c20b', 'status-bad': '#d92d3a', gate: '#f9c20b' });
  const ROW_HEADS = Object.freeze({ airline: 'airline', city: 'destination', flight: 'flight', gate: 'gate', time: 'time', status: 'status', weather: 'weather', revised: 'revised' });
  // (v24335: the titles of what only a row of its own has)
  const ROW_COLUMNS = TABLE_COLUMNS.concat([
    { key: 'weather', words: function () { return ROW_HEADS.weather; }, label: function (arrivals, context) { return T('weather', context); } },
    { key: 'revised', words: function () { return 'colRevised'; }, label: function (arrivals, context) { return T('colRevised', context); } }
  ]);
  // v24335 - THE WHOLE ROW IN THE COLOUR OF WHAT IT SAYS (row.states), as on the
  // flight boards (css/flight-display.css): its ground and its words
  const ROW_STATES = Object.freeze({ 'Delayed': ['#edbb00', '#102437'], 'Final call': ['#f28c00', '#102437'], 'Cancelled': ['#a50d24', '#ffffff'], 'Diverted': ['#a61b2b', '#ffffff'],
    'Gate closed': ['#262d36', '#aab3be'], 'Departed': ['#262d36', '#aab3be'], 'Arrived': ['#262d36', '#aab3be'] });
  // the name of an airline as its own logo, in the cut that is read on this ground
  function rowName(code, ground) {
    const word = wordmarkOf(code), dark = darkInk(inkOn(ground, '#ffffff')), src = Array.isArray(word) && word[dark ? 0 : 1];
    const given = wornBy(code), cut = Schema.KIT.cuts.slice(1).find(function (one) { return src && src === given[one]; }) || '';
    return typeof src === 'string' && src ? '<img src="' + escapeHTML(src) + '" alt="' + escapeHTML(airlineFromFlight(code + '1').name) + '"' + orOurs(code, cut) + '>' : '';
  }
  const ROW_GAPS = Object.freeze({ none: 0, wide: 0.024 }), ROW_ROUND = Object.freeze({ none: 0, pill: 0.5 });
  function rowCalm(status) { return status === 'On time' || status === 'Scheduled' || status === 'Expected' || status === 'Departed' || status === 'Arrived'; }
  function ownRow(module, context) { return onlyLater(module.props, context) ? null : Schema.rowOf(module.type, module.props && module.props.row); }
  // v24327 - the room of a list: who took the photo behind it has a line under it
  // (css .has-behind.has-credit)
  function listRoom(module, context) {
    const room = boxOf({ layout: module.layout }, context), set = behindNow(module, context);
    return set && credited(set.picture) ? Object.assign({}, room, { h: Math.max(1, room.h - creditRoom(module, context)) }) : room;
  }
  // What the rows stand on, one and the next: css is how it is drawn, flat the
  // colour that words on it are read on. Staff see the colours they chose as they
  // are; the usual ones let a picture through as far as a status is still read
  // (Schema.BEHIND_STATUS, whatever the picture).
  // (usual: of a list that has others, deskPaint)
  function rowGrounds(row, set, usual) {
    return [0, 1].map(function (index) {
      const own = index && row.ground2 || row.ground, dark = (index ? 89 : 85) / 100;
      if (own || !set || !set.picture) return { css: own || (usual || ROW_GROUNDS)[index], flat: own || (usual || ROW_GROUNDS)[index] };
      return { css: darkOn(Math.round(1000 * Math.max(0, 1 - (1 - dark) / (1 - set.shade / 100))) / 10), flat: ckMix('#ffffff', BEHIND_DARK, dark) };
    });
  }
  // the sizes of the list, in hundredths of the width of the picture
  function rowSizes(module, context, row, paged) {
    const room = listRoom(module, context), perPage = listPage(module.props), title = Schema.titleLine(room.h, room.w);
    const head = row.heads === 'apart' && context.screenParts ? Math.min(0.4 * room.h, underTitles(module, context)) : row.heads !== false ? title : paged ? 0.7 * title : 0, gap = (row.gap ? ROW_GAPS[row.gap] : 0.01) * room.h;
    return { head: head, gap: gap, line: Math.max(0.5, (room.h - head) / perPage - gap), wide: room.w };
  }
  // (v24331: the titles that are parts of their own can be higher or lower than the
  // line they had: no flight is ever under them)
  function underTitles(module, context) {
    const shape = context.screenShape || {}, ratio = (Number(shape.height) || 1080) / (Number(shape.width) || 1920);
    return context.screenParts.reduce(function (low, part) { return Schema.onTitleLine(module, part) ? Math.max(low, part.layout.y + part.layout.h - module.layout.y) : low; }, 0) * ratio * (context.roomShare || 1);
  }
  // the place of the smallest letters that are read, in hundredths of the row:
  // 16 of the 1080 dots of the short side (the editor warns of the same, rowSmall)
  function rowHigh(sizes, context) {
    const shape = context.screenShape || context.canvas || {}, wide = Number(shape.width) || 1920, high = Number(shape.height) || 1080;
    return Math.ceil(125 * 16 / 10.8 * Math.min(wide, high) / wide / sizes.line * 10) / 10;
  }
  // where a part stands and how large its letters are: the editor moves it with
  // the same (studio.js), so what is dragged is what is drawn
  function rowPlace(part, sizes) {
    const high = part.h / 100 * sizes.line, wide = part.w / 100 * sizes.wide;
    return {
      place: 'inset-inline-start:' + part.x + '%;top:' + part.y + '%;width:' + part.w + '%;height:' + part.h + '%;' +
        (part.sign ? 'padding:' + (part.shows === 'logo' ? (0.1 * Math.min(high, wide)).toFixed(3) + 'cqw' : '0 ' + Math.min(0.16 * high, 0.06 * wide).toFixed(3) + 'cqw') + ';border-radius:' + (0.14 * high).toFixed(3) + 'cqw;' : ''),
      // (and never wider than it: a high narrow place has small letters)
      size: Math.min(high / 1.25 * (part.sign ? 0.78 : 1), 1.6 * wide).toFixed(4) + 'cqw'
    };
  }
  function rowPart(part, row, entry, sizes, ground, ink, module, context, state) {
    // (a final call is as in every list where that colour is read on the row; else,
    // and in a box of its own, it is yellow)
    const flight = entry.row, name = part.shows, tint = flight[4] !== 'Final call' ? statusClass(flight[4]) : !part.sign && tintOn('status-good', ground, '') ? 'status-good' : 'status-warn', faint = ckMix(ground, ink, 0.16);
    // (v24327: what is wrong with a flight is seen on every colour: where its own
    // is lost there it stands in a box of it, its letters as large as the others)
    // (v24335: not where the whole row has the colour of it)
    const boxed = state ? part.sign && name !== 'status' : part.sign || name === 'status' && ['status-warn', 'status-bad'].indexOf(tint) !== -1 && !tintOn(tint, ground, '');
    const at = Object.assign(rowPlace(boxed ? Object.assign({}, part, { sign: true }) : part, sizes), boxed && !part.sign ? { size: rowPlace(part, sizes).size } : null);
    const open = function (more) { return '<span class="fx-part is-' + name + (boxed ? ' is-sign' : '') + '" data-part="' + name + '" style="' + at.place + more + '">'; };
    const known = name !== 'gate' || /[A-Z0-9]/i.test(String(flight[2] || ''));
    // (a box round nothing would be a sign that says nothing; that all is well
    // is said quietly, so the box of a late flight is the one that is seen)
    const calm = name === 'status' && rowCalm(flight[4]);
    const wanted = boxed && known && !calm ? name === 'status' ? ownValue(ROW_SIGN, tint) : part.color || ownValue(ROW_SIGN, name) : '';
    // (a box in the colour of the row itself would be no box)
    // (and one that staff chose is seen where it is another colour, as light as the
    // row or not; that a flight is late is seen by who sees no red and green too)
    const seen = function (colour) { return !!colour && (ckContrast(colour, ground) >= 1.25 || name !== 'status' && ckFar(colour, ground) >= 90); };
    const sign = boxed && known ? [wanted].concat(wanted && name === 'status' ? ownValue(TINTS, tint) || [] : []).find(seen) || faint : '';
    if (name === 'logo') return open(sign ? 'background:' + sign + ';' : '') + airlineLogoHTML(airlineFromFlight(flight[0]).code) + '</span>';
    const named = name === 'airline' && part.art ? rowName(airlineFromFlight(flight[0]).code, sign || ground) : '';
    if (named) return open((sign ? 'background:' + sign + ';' : '') + '--to:' + ({ center: 'center', right: 'right' }[part.align] || 'left') + ';').replace('is-airline', 'is-airline is-art') + named + '</span>';
    const plain = state || row.states && calm && name === 'status' ? ink : name === 'status' ? tintOn(tint, calm && sign || ground, ink) : inkOn(ground, part.color || (name === 'gate' && ckContrast('#6cc7ff', ground) >= 4.5 ? '#6cc7ff' : ink));
    const arrivals = listSide(module, context) === 'arrivals', facts = flight.facts || {}, board = facts.board || {}, desk = context.family === 'checkin' ? ckIn(context, ckLead(context)) : context;
    const code = function () { return String(facts.code || (/\(([A-Z0-9]{3,4})\)\s*$/.exec(String(flight[1] || '')) || [])[1] || ''); }, none = '<i class="fx-nothing">—</i>';
    const words = {
      code: function () { return bdi(code()); },
      weather: function () { const its = typeof context.weatherOf === 'function' ? context.weatherOf(code()) : null; return its && its.temperature != null ? wxIconHTML(its) + bdi(its.temperature + '°' + (its.unit || 'C')) : none; },
      // (the new time, where there is one: the planned one stands beside it)
      revised: function () { return board.upd ? escapeHTML(displayTime(board.upd, desk)) : none; },
      airline: function () { return escapeHTML(airlineFromFlight(flight[0]).name); },
      city: function () { return wholeNames(String(flight[1]).replace(/\s*\([A-Z]{3}\)$/, '')); },
      flight: function () { return escapeHTML(flight[0]); },
      gate: function () { return (part.word && known ? '<small>' + deskSays(context, function (its) { return T(arrivals ? 'colBelt' : 'gateWord', its); }) + '</small> ' : '') + bdi(flight[2]); },
      time: function () { return escapeHTML(displayTime(row.parts.some(function (one) { return one.shows === 'revised'; }) && board.time || flight[3], desk)); },
      status: function () { return deskSays(context, function (its) { return statusText(flight[4], its); }); }
    }[name]();
    return open((sign ? 'background:' + sign + ';' : '') + 'color:' + (sign && !calm ? inkOn(sign, ink) : plain) + ';text-align:' + ({ center: 'center', right: 'end' }[part.align] || 'start') + ';') +
      '<span data-field="' + name + '" data-fit data-fit-floor="0.04" data-fit-group="' + escapeHTML(module.id + ':row-' + name) + '" style="font-size:' + at.size + ';font-weight:' + (part.weight || 700) + '">' + words + '</span></span>';
  }
  // The titles stand over the topmost part of each place of the row, as far as
  // the next one where there is room.
  function rowHeads(row, arrivals, context, module, pager, sizes) {
    const facts = row.parts.filter(function (part) { return part.shows !== 'logo' && part.shows !== 'code'; });
    const over = facts.filter(function (part) {
      return !facts.some(function (other) { return other !== part && other.y + other.h <= part.y + 1.5 && Math.min(part.x + part.w, other.x + other.w) - Math.max(part.x, other.x) > 0.3; });
    }).sort(function (a, b) { return a.x - b.x; });
    const end = pager ? 100 - Math.min(30, (ckEms(pager) * 1.15 + 3) * 0.46 * sizes.head / sizes.wide * 100) : 100;
    return over.map(function (part, index) {
      const next = over[index + 1], before = over[index - 1];
      let from = part.x, to = part.x + part.w;
      if (part.align === 'right') from = before ? Math.min(from, before.x + before.w + 0.8) : 0;
      else if (part.align !== 'center') to = !next ? 100 : next.align === 'right' ? to : Math.max(to, next.x - 0.8);
      const title = ROW_COLUMNS.find(function (column) { return column.key === ROW_HEADS[part.shows]; }), desk = context.family === 'checkin' ? inEach(context, function (its) { return title.label(arrivals, its); }) : null;
      const label = desk ? desk.map(function (half) { return half.text; }).join(' | ') : title.label(arrivals, context);
      // (the one beside the number of the page is as small as it must be: the
      // others keep their size. None is there where it would be cut)
      const beside = to > end, need = ckEms(label.toUpperCase()) * 1.1 * 0.56 * 0.45 * sizes.head / sizes.wide * 100;
      to = Math.min(to, end);
      if (to - from < Math.max(2, need)) return '';
      return '<span class="fx-part"' + (context.measuring ? ' data-words="' + title.words(arrivals) + '"' : '') + ' style="inset-inline-start:' + from.toFixed(2) + '%;top:0;width:' + (to - from).toFixed(2) + '%;height:100%;text-align:' + ({ center: 'center', right: 'end' }[part.align] || 'start') + '">' +
        '<span data-fit data-fit-floor="0.45"' + (beside ? '' : ' data-fit-group="' + escapeHTML(module.id + ':heads') + '"') + '>' + (desk ? ckSide(desk) : escapeHTML(label)) + '</span></span>';
    }).join('');
  }
  // (v24335: the titles are read to become parts of their own, and the last one ends
  // where its column ends: with one page it stays there, and the number, when there
  // is one, has its place before it where there is room)
  function pageBefore(row, arrivals, context, pager, sizes) {
    const all = row.parts.filter(function (part) { return ROW_HEADS[part.shows]; }).sort(function (a, b) { return a.x + a.w - b.x - b.w; }), last = all[all.length - 1], from = all[all.length - 2];
    if (!last || last.align !== 'right' || !from) return false;
    const wide = function (part) { return ckEms(ROW_COLUMNS.find(function (column) { return column.key === ROW_HEADS[part.shows]; }).label(arrivals, context).toUpperCase()) * 1.3 * 0.56 * sizes.head / sizes.wide * 100; };
    return last.x + last.w - wide(last) - (ckEms(pager) * 1.15 + 3) * 0.46 * sizes.head / sizes.wide * 100 > (from.align === 'right' ? from.x + from.w : from.x + wide(from));
  }
  // The corners of a row are as round as was chosen, and never so round that they
  // cut what stands in a corner (letters have a little air over them).
  function rowCorner(row, sizes) {
    return row.parts.reduce(function (round, part) {
      const side = Math.max(0, Math.min(part.x, 100 - part.x - part.w)) / 100 * sizes.wide;
      const up = Math.max(0, Math.min(part.y, 100 - part.y - part.h) + (part.sign || part.shows === 'logo' ? 0 : 0.1 * part.h)) / 100 * sizes.line;
      return Math.min(round, side + up + Math.sqrt(2 * side * up));
    }, Math.min(0.5, row.round ? ROW_ROUND[row.round] : 0.09) * sizes.line);
  }
  // v24330 - THE NEXT FLIGHTS OF A CHECK-IN SCREEN in a row that staff laid out:
  // in the colours that screen has for its rows, and each word in its languages.
  function deskPaint(context) {
    if (context.family !== 'checkin') return null;
    const paint = ckPaint(context);
    return { grounds: [paint.odd, paint.even], inks: [paint.oddInk, paint.evenInk], head: ckRgb(paint.cols) ? paint.cols : paint.dark };
  }
  // what read(context of one language) says, in each of them
  function inEach(context, read) {
    return ckHalves(ckLangs(context).map(function (lang) { const text = String(read(ckIn(context, lang)) || ''); return { lang: lang, text: text, html: escapeHTML(text) }; }));
  }
  function deskSays(context, read) { return context.family === 'checkin' ? ckSide(inEach(context, read)) : escapeHTML(read(context)); }
  function ownTable(module, context, laid, source, pages, page, empty) {
    const arrivals = listSide(module, context) === 'arrivals', sizes = rowSizes(module, context, laid, pages > 1), perPage = listPage(module.props), row = Schema.rowSeen(laid, rowHigh(sizes, context));
    // (v24331: 'apart': the titles and the number of the page are parts of their own,
    // and their line is free. While they are read, there is room for the number)
    const apart = row.heads === 'apart', pager = apart ? '' : pages > 1 || context.measuring && row.heads !== false ? (row.heads === false ? TU('colPage', context) + ' ' : '') + (page + 1) + ' / ' + Math.max(2, pages) : '', corner = rowCorner(row, sizes);
    const desk = deskPaint(context), set = behindNow(module, context), grounds = rowGrounds(row, set, desk && desk.grounds), columns = Schema.rowColumns(row);
    // (the line of titles: its own colour, that of the rows but darker, or as the rows on a picture)
    // (those of the list itself are no colour that staff chose: a picture is seen through them)
    const picture = !row.ground && !!set && !!set.picture, own = picture && row.headGround === Schema.ROW_TITLES.headGround ? '' : row.headGround, through = !own && picture, dim = rowGrounds({}, set)[1];
    const top = own || (through ? dim.flat : desk && !row.ground ? desk.head : ckMix(row.ground || ROW_GROUNDS[0], '#000000', 0.28)), at = function (size) { return size.toFixed(3) + 'cqw'; };
    const head = sizes.head && apart ? '<div class="fx-cols"></div>' : sizes.head ? '<div class="fx-cols" style="' + (row.heads === false ? '' : 'background:' + (through ? dim.css : top) + ';') + 'color:' + inkOn(top, row.headInk || '#8ecae6') + '">' + (row.heads === false ? '' : rowHeads(row, arrivals, context, module, context.measuring && pages < 2 && pager && context.family !== 'checkin' && pageBefore(row, arrivals, context, pager, sizes) ? '' : pager, sizes)) +
      (pager ? '<span class="fx-page">' + escapeHTML(pager) + '</span>' : '') + '</div>' : '';
    // (the weather of a place is drawn white: on a light row it is dark, as its words)
    const skied = row.parts.some(function (part) { return part.shows === 'weather'; });
    const body = source.map(function (entry, index) {
      const state = row.states ? ownValue(ROW_STATES, entry.row[4]) : null, ground = state ? { css: state[0], flat: state[0] } : grounds[index % 2], usual = desk && !row.ground ? desk.inks[index % 2] : '#ffffff', ink = state ? state[1] : inkOn(ground.flat, row.ink || usual);
      return '<div class="fx-row' + (skied && darkInk(ink) ? ' has-dark-ink' : '') + '" style="background:' + ground.css + ';color:' + ink + '">' + columns.map(function (column) {
        return column.colour && !state ? '<i class="fx-col" style="inset-inline-start:' + column.from + '%;width:' + (column.to - column.from).toFixed(2) + '%;background:' + column.colour + '"></i>' : '';
      }).join('') + row.parts.map(function (part) {
        const on = state ? '' : columns.find(function (column) { return column.shows.indexOf(part.shows) !== -1; }).colour;
        return rowPart(part, row, entry, sizes, on || ground.flat, on ? inkOn(on, row.ink || usual) : ink, module, context, state);
      }).join('') + '</div>';
    }).join('') + (source.length ? '<div class="fx-row fx-row-blank"></div>'.repeat(Math.max(0, perPage - source.length)) : empty);
    return '<div class="fx-table is-own' + (row.caps === false ? ' as-written' : '') + '" style="--fx-head:' + at(sizes.head) + ';--fx-gap:' + at(sizes.gap) + ';--fx-corner:' + at(corner) + ';--fx-none:' + at(Math.min(4, 0.4 * sizes.line, 0.07 * sizes.wide)) + '">' + head + body + '</div>';
  }

  // v24310 - THE FLIGHTS OF A LIST. On a belt screen that says one belt large
  // (the piece "Belt") a list of every belt would put bags on it that are not
  // there: staff can keep the list to the flights of that belt (props.oneBelt).
  // Those that are down, and after them the next ones as far as the first page
  // goes: no pages of flights that come hours later.
  function listRows(props, direction, context) {
    const rows = context.rows && context.rows[direction] || [];
    if (!props || props.oneBelt !== true || context.family !== 'bids' || direction !== 'arrivals' || !rows[0]) return rows;
    const place = function (row) { return String(row[2] || '').trim(); }, belt = place(rows[0]);
    // (one page of it, and in a row of TVs one page on each)
    const most = Math.min(12, Math.max(3, Number(props.maxRows) || 5)) * (context.part ? context.part.of : 1);
    const its = /[A-Z0-9]/i.test(belt) ? rows.filter(function (row) { return place(row) === belt; }) : rows;
    const down = its.filter(function (row) { return row[4] === 'Landed' || row[4] === 'Arrived'; });
    return down.length > most ? down : its.slice(0, most);
  }
  // v24321 - ONE LIST OVER SEVERAL TVS SIDE BY SIDE (context.part { at, of }):
  // each TV has the next rows, and with more pages than TVs they all turn at
  // the same moment. Where the rows of this screen begin in the list, and which
  // of how many turns it is (one turn for all the TVs: nothing turns).
  function pagesOf(count, perPage, props, context) {
    const part = context && context.part || { at: 1, of: 1 }, pages = Math.max(1, Math.ceil(count / perPage / part.of));
    const page = turnAt(pages, tablePageSeconds(props), context);
    return { from: (page * part.of + part.at - 1) * perPage, page: page, pages: pages };
  }
  // v24331 - THE NUMBER OF THE PAGE OF A LIST by itself, the live value {list.page}:
  // that of the list nearest to the words, "2 / 3", and nothing while all its
  // flights are on one page. Words that say nothing else are not there then.
  function listNear(at, context) {
    const lists = (context.screenParts || []).filter(function (part) { return (part.type === 'flight-table' || part.type === 'claim-table') && !onlyLater(part.props, context); });
    const gap = function (list) { const its = list.layout || {}, near = at || {}, x = Math.max(0, its.x - near.x - near.w, near.x - its.x - its.w), y = Math.max(0, its.y - near.y - near.h, near.y - its.y - its.h); return x * x + y * y; };
    return lists.slice().sort(function (a, b) { return gap(a) - gap(b); })[0] || null;
  }
  function listPageSaid(context) {
    const list = listNear(context.textAt, context);
    if (!list) return '';
    const turn = pagesOf(listRows(list.props, listSide(list, context), context).length, listPage(list.props), list.props, context);
    // (while a row is laid out the editor holds the first page)
    return turn.pages > 1 ? (context.heldList === list.id ? 1 : turn.page + 1) + ' / ' + turn.pages : '';
  }
  function saysPageAlone(module) {
    const text = module.type === 'text' && module.props && module.props.text, all = !text ? [] : typeof text === 'string' ? [text] : Object.keys(text).map(function (lang) { return text[lang]; }).filter(Boolean);
    return all.length > 0 && all.every(function (words) { return String(words).trim() === '{list.page}'; });
  }
  // the mark of a page has the slanted edge it has in the lists (props.lean)
  // (v24332: and so can any words on a colour)
  function pageLeans(module) { return module.type === 'text' && !!module.props && module.props.lean === true && !!(Schema.behindOf(module.type, module.props) || {}).colour; }
  function pageUnsaid(module, context) { return saysPageAlone(module) && !listPageSaid(Object.assign({}, context, { textAt: module.layout })); }
  function listSide(module, context) { return module.props.direction || (context.family === 'bids' ? 'arrivals' : 'departures'); }
  function listPage(props) { return Math.min(12, Math.max(3, Number(props.maxRows) || 5)); }
  // a name with a hyphen in it is one word (Mont-Joli, never MONT- over JOLI):
  // it stands whole and is made smaller whole
  function wholeNames(name) { return escapeHTML(name).replace(/\S*-\S*/g, function (word) { return '<span class="fx-whole">' + word + '</span>'; }); }
  function tableContent(module, context) {
    if (onlyLater(module.props, context)) return laterContent(module, context);
    const direction = listSide(module, context);
    const arrivals = direction === 'arrivals', own = ownRow(module, context);
    const hidden = module.props.columns && typeof module.props.columns === 'object' ? module.props.columns : {};
    const columns = TABLE_COLUMNS.filter(function (column) { return hidden[column.key] !== false; });
    const perPage = listPage(module.props);
    const big = module.props.big === true ? bigTable(module, context, columns, perPage) : null;
    const grid = big ? big.grid : 'grid-template-columns:' + columns.map(function (column) { return column.track; }).join(' ') + ';';
    let indexed = listRows(module.props, direction, context).map(function (row, index) { return { row: row, index: index }; });
    if (module.props.sort !== 'manual') {
      indexed = indexed.slice().sort(function (a, b) {
        const left = timeToMinutes(a.row[3]);
        const right = timeToMinutes(b.row[3]);
        if (left == null && right == null) return a.index - b.index;
        if (left == null) return 1;
        if (right == null) return -1;
        return left - right || a.index - b.index;
      });
    }
    // (the editor holds the first page while the row is laid out on it)
    const turn = pagesOf(indexed.length, perPage, module.props, context), pages = turn.pages, held = context.heldList === module.id;
    const page = held ? 0 : turn.page, from = held ? 0 : turn.from;
    const source = indexed.slice(from, from + perPage);
    // no rows because the feed could not be read is said so, not "no flights";
    // and the last TV of a row, past the last flight, has empty rows
    const empty = indexed.length ? '<div class="fx-row fx-row-blank"></div>'.repeat(perPage)
      : '<div class="fx-empty" data-fit>' + escapeHTML(T(context.feedDown ? 'feedUnavailable' : 'noScheduled', context)) + '</div>';
    // (v24335: an empty list in the colour its rows have)
    if (own) return ownTable(module, context, own, source, pages, page, ckRgb(own.ground) ? empty.replace('data-fit>', 'data-fit style="background:' + own.ground + ';color:' + inkOn(own.ground, own.ink || '#ffffff') + '">') : empty);
    // the airline's head stands over its logo and its name (the logo's own
    // head is empty): Fluggesellschaft whole at the size of the others
    const heads = [];
    columns.forEach(function (column, index) {
      if (column.key === 'logo' && columns[index + 1] && columns[index + 1].key === 'airline') return;
      const span = column.key === 'airline' && index > 0 && columns[index - 1].key === 'logo' ? ' style="grid-column:span 2"' : '';
      heads.push('<span data-fit data-fit-group="' + escapeHTML(module.id + ':heads') + '"' + span + '>' + escapeHTML(column.label(arrivals, context)) + '</span>');
    });
    const pager = pages > 1 ? '<span class="fx-page">' + escapeHTML(TU('colPage', context)) + ' ' + (page + 1) + ' / ' + pages + '</span>' : '';
    const header = '<div class="fx-cols' + (big && pager ? ' has-page' : '') + '" style="' + grid + '">' + heads.join('') + (big ? pager : '') + '</div>';
    let body = source.map(function (entry) {
      const row = entry.row;
      return '<div class="fx-row' + rowSceneClass(context, row[4]) + '" style="' + grid + '">' +
        columns.map(function (column) { return tableCell(column.key, row, context, module.id); }).join('') + '</div>';
    }).join('');
    for (let filler = source.length; source.length && filler < perPage; filler += 1) body += '<div class="fx-row fx-row-blank"></div>';
    if (!source.length) body = empty;
    if (big) return '<div class="fx-table is-big' + listGround(module, context) + '"' + big.style + '>' + header + body + '</div>';
    return '<div class="fx-table' + (surfaceClass(module) || listGround(module, context)) + '">' + header + body + pager + '</div>';
  }

  // v24238 — an ad's pictures, from the asset or media library, shown in
  // turn (the retired Template Designer's rotating ad): which one is on
  // screen follows the clock, as the table's pages do, so the editor, the
  // player and every TV playing the design show the same picture.
  const AD_PICTURES_MAX = 8;
  function adPictures(props) {
    return (Array.isArray(props.images) ? props.images : []).filter(safePicture).slice(0, AD_PICTURES_MAX);
  }
  function adSeconds(props) { return safeNumber(props.seconds, 3, 120, 8); }
  // v24315 - the day and the minutes at the airport of the screen, the real ones
  // (as the hours of a look, whatever a clock on the picture says)
  // the time a picture or a page goes by: TVs side by side by the clock they
  // share, and not each by its own (v24321)
  function turnClock(context) {
    if (context && context.part && Number.isFinite(context.flightNowMs)) return context.flightNowMs;
    return context && Number.isFinite(context.nowMs) ? context.nowMs : Date.now();
  }
  function dayThere(context) {
    if (!Strings) return null;
    try {
      const zone = context && context.airport && context.airport.timezone || undefined, now = new Date(turnClock(context));
      const part = function (name) { const only = {}; only[name] = 'numeric'; return parseInt(Strings.date(now, langOf(context || {}), only, zone), 10); };
      const clock = Strings.time(now, langOf(context || {}), zone, { clock24: true }).split(':').map(Number), two = function (number) { return String(number).padStart(2, '0'); };
      return { day: part('year') + '-' + two(part('month')) + '-' + two(part('day')), minutes: clock[0] * 60 + clock[1] };
    } catch (error) { return null; }
  }
  // the pictures of an advert that are on now (props.adTimes, studio-schema.js
  // advertState); the editor holds the one whose times are being set
  function adPicturesNow(module, context) {
    const props = module.props || {}, pictures = adPictures(props), held = context && context.heldAd;
    if (held && held.id === module.id && pictures.indexOf(held.src) !== -1) return [held.src];
    const times = props.adTimes ? Schema.advertTimes(props.adTimes) : [];
    if (!times.length || !pictures.length) return pictures;
    const now = dayThere(context);
    return pictures.filter(function (src) { return Schema.advertState(times.find(function (time) { return time.src === src; }), now) === 'on'; });
  }
  // v24329 - several of them at once, whole, side by side (props.together): the
  // ones of this turn. As many as were asked for stand there as long as there
  // are; the rest has its turn after them
  function adsTogether(module, context) {
    const props = module.props || {}, many = Schema.togetherOf(props), pictures = adPicturesNow(module, context);
    // (the only one that is on now is whole as well)
    if (!many || !pictures.length || adPictures(props).length < 2) return [];
    const turn = turnAt(Math.ceil(pictures.length / many), adSeconds(props), context);
    return pictures.slice(turn * many, turn * many + many);
  }
  // in the rows that make the pictures largest, for logos about twice as wide as
  // they are high
  const AD_BAND = 4.6;   // about as high as one line of words on an advert, in hundredths of the width
  function adColumns(count, wide, high) {
    let best = 1, most = 0;
    for (let columns = 1; columns <= count; columns += 1) {
      const cell = Math.min(wide / columns / 2, high / Math.ceil(count / columns));
      if (cell > most + 0.01) { most = cell; best = columns; }
    }
    return best;
  }
  function adPictureNow(module, context) {
    const pictures = adPicturesNow(module, context);
    if (!pictures.length) return '';
    return pictures[turnAt(pictures.length, adSeconds(module.props), context)];
  }

  // Which of `count` pages or pictures is on screen, each `seconds` long, by
  // the clock of the context (one formula for the tables and the ads).
  function turnAt(count, seconds, context) {
    if (!(count > 1)) return 0;
    return Math.floor(turnClock(context) / 1000 / seconds) % count;
  }
  function tablePageSeconds(props) { return Math.min(60, Math.max(3, Number(props && props.pageSeconds) || 8)); }

  // v24238 — the page of a table or the picture of an ad on screen now, ''
  // for a module that does not turn: the player and the editor draw again
  // when this changes, not on every tick of their clock.
  function turnOf(module, context) {
    if (!module || module.enabled === false) return '';
    const props = module.props || {};
    if (module.type === 'city-photo') return cityPhotoOf(props, context) || standInTurn(props, context);
    // (the light on the Earth and the times there, by the minute)
    if (module.type === 'earth-map') return Math.floor(flightClock(context) / 60000) + (page && page.FIDS_EARTH_PLACES ? '+' : '');
    if (module.type === 'flight-piece' && props.shows === 'aircraft') return pieceTurn(props, context) + standInTurn(props, context);
    if (module.type === 'flight-piece') return pieceTurn(shownNow(module, context).props || props, context);
    if (module.type === 'advertisement') {
      // (a picture whose time has come or is over changes what is drawn too)
      const now = adPicturesNow(module, context), count = adsTogether(module, context).length ? Math.ceil(now.length / Schema.togetherOf(props)) : now.length, turn = count > 1 ? String(turnAt(count, adSeconds(props), context)) : '';
      return (props.adTimes ? turn + now.join(' ') : turn) + spreadOf(props, context);
    }
    if (module.type === 'image') return spreadOf(props, context);
    if (module.type !== 'flight-table' && module.type !== 'claim-table' || onlyLater(props, context)) return '';
    const direction = props.direction || (context.family === 'bids' ? 'arrivals' : 'departures');
    const perPage = Math.min(12, Math.max(3, Number(props.maxRows) || 5));
    const turn = pagesOf(listRows(props, direction, context).length, perPage, props, context);
    return (context.part ? context.part.at + '/' + context.part.of + ' ' : '') + (turn.pages > 1 ? turn.page : '');
  }

  // v24321 - ONE PICTURE OVER THE TVS OF A ROW (props.spread): it is as wide as
  // all of them, and each TV shows its piece of it. On a TV of its own, and in
  // the editor, it is a picture as any other.
  function spreadOf(props, context) {
    const part = props.spread === true && context && context.part;
    return part ? ';position:absolute;top:0;left:' + (1 - part.at) * 100 + '%;width:' + part.of * 100 + '%;max-width:none' : '';
  }
  // v24325 - which part of a picture stays when it is cut to the shape of its
  // place (props.focus), and how dark it is made (props.shade)
  function placeIn(props, context) { return Schema.BEHIND.focus.indexOf(props.focus) > -1 && props.focus !== 'c' && !spreadOf(props, context) ? ';object-position:' + BEHIND_AT[props.focus] : ''; }
  function darkOn(shade) { return 'rgba(' + ckRgb(BEHIND_DARK).join(',') + ',' + shade / 100 + ')'; }
  function darker(props) { const shade = Schema.shadeOf(props.shade); return shade ? '<i class="fx-shade" style="background:' + darkOn(shade) + '"></i>' : ''; }
  // (a line of the screen: a box so thin that it has no inside)
  // (v24332: and one whose slant is whole goes out of its place at its sides)
  function thinBox(module) { return module.type === 'box' && !!module.layout && (Math.min(module.layout.w, module.layout.h) < 1.5 || !!module.props && module.props.whole === true && !!Number(module.props.skew)); }
  function advertisementContent(module, context) {
    const group = adsTogether(module, context), captions = function () {
      return (module.props.headline ? '<b>' + typed(module, 'headline', context) + '</b>' : '') + (module.props.body ? '<span>' + typed(module, 'body', context) + '</span>' : '');
    };
    if (group.length) {
      // (words have a band of their own, under the pictures: a logo is never covered)
      const room = boxOf(module, context), words = captions(), columns = adColumns(Math.min(Schema.togetherOf(module.props), adPicturesNow(module, context).length), room.w, Math.max(1, room.h - (words ? AD_BAND : 0)));
      return '<div class="fx-ads-all"><div class="fx-ads" style="--columns:' + columns + ';--lines:' + Math.ceil(Math.min(Schema.togetherOf(module.props), adPicturesNow(module, context).length) / columns) + '">' + group.map(function (src) {
        return '<span><img src="' + escapeHTML(src) + '" alt="" onerror="this.style.visibility=\'hidden\'">' + photoCredit(src, context, false, true) + '</span>';
      }).join('') + '</div>' + (words ? '<div class="mod-band fx-ads-words">' + words + '</div>' : '') + '</div>';
    }
    const picture = adPictureNow(module, context);
    if (picture) {
      // the picture fills the zone; words typed for it sit on it, in the
      // language on screen (no greeting over a picture nobody captioned)
      const words = captions();
      return '<div class="fx-image fx-ad-picture" style="position:relative">' +
        '<img src="' + escapeHTML(picture) + '" alt="" style="object-fit:' + (spreadOf(module.props, context) || module.props.showAll !== true ? 'cover' : 'contain') + placeIn(module.props, context) + spreadOf(module.props, context) + '">' +
        (words ? '<div class="mod-band" style="position:absolute;left:0;right:0;bottom:0;height:auto;padding:.7em 3%;border-radius:0;background:rgba(6,16,31,.84)">' + words + '</div>' : '') + photoCredit(picture, context, !!words) + '</div>';
    }
    // v24310 - the place of the adverts in a ready template (props.quiet) stays
    // clear until it has a picture or words: what is behind it is seen. The
    // editor says that it is there.
    // So does one that has pictures, none of which is on now (v24315): its
    // words are of those pictures, and go with them.
    if (adPictures(module.props).length) return standsHere(context, 'adverts-off');
    if (module.props.quiet === true && !module.props.headline && !module.props.body) return standsHere(context, 'adverts').replace('fx-piece-none', 'fx-piece-none is-over');
    // v23970 — an ad with no copy yet greets in the screen's language; the
    // English sample lines it carried showed on any screen left unedited.
    const headline = module.props.headline ? typed(module, 'headline', context) : escapeHTML(T('greetBoard', context));
    const body = module.props.body ? typed(module, 'body', context) : '';
    return '<div class="preview-ad mod-fill" data-fit><small class="ad-label">' + escapeHTML(TU('advertisement', context)) + '</small><b class="ad-head">' + headline + '</b><small class="ad-body">' + body + '</small></div>';
  }

  function weatherFooterContent(module, context) {
    const weather = context.weather || {};
    const temperature = weather.temperature != null ? weather.temperature + '°' + (weather.unit || 'C') : '—';
    const ticker = module.props.ticker ? typed(module, 'ticker', context)
      : escapeHTML(T('greetBoard', context)) + ' · ' + resolveTokens('{airport.name}', context);
    const chip = context.nextLanguage ? escapeHTML(context.nextLanguage) : escapeHTML(String(context.language || 'EN').toUpperCase());
    return '<div class="fx-footer"><span class="fx-temp">' + wxIconHTML(weather) + escapeHTML(temperature) + '<small>' + escapeHTML(wxWord(weather, context)) + '</small></span>' +
      '<span class="fx-ticker" data-fit>' + ticker + '</span>' +
      // (the empty place is part of the line: without it the chip would move)
      '<span class="fx-foot-right"><small></small><span class="fx-chip">' + chip + '</span></span></div>';
  }

  function destinationWeatherContent(module, context) {
    const departure = firstRow(context, 'departures');
    // the weather where the flight goes (the player reads it for the city of
    // the row); the editor's preview has only the one sample
    const weather = (context.destinationWeather !== undefined ? context.destinationWeather : context.weather) || {};
    const temperature = weather.temperature != null ? weather.temperature + '°' + (weather.unit || 'C') : '—';
    const city = escapeHTML(String(departure[1]).split(' (')[0]);
    // v24237 — the card of the boards: the label, the board's icon for the
    // sky beside the temperature, the city, and the word for the sky (it was
    // 10 px, and on a TV pushed out under the card by its padding)
    return '<div class="wx-card mod-fill" data-fit><small class="wx-label">' + escapeHTML(TU('weather', context)) + '</small>' +
      '<div class="wx-body"><div class="wx-now">' + wxIconHTML(weather) + '<b class="wx-temp">' + escapeHTML(temperature) + '</b></div>' +
      '<b class="wx-city">' + city + '</b><span class="wx-word">' + escapeHTML(wxWord(weather, context) || T('noData', context)) + '</span></div></div>';
  }

  // v24332 - THE STATUS IN WORDS, on a gate screen that says a final call by itself
  // (saysAlways): the word of a Status, by the clock too, in the words of staff and in
  // the ready parts of an older screen. Else one TV says Final call and On time of the
  // same flight.
  function saidNow(row, context) {
    const its = context.byClock === true && context.family === 'gids' ? pieceFact('status', 'departures', context) : null;
    return its && its.value ? its : { value: statusText(row[4], context), tint: statusClass(row[4]) };
  }
  function gateFlightContent(module, context) {
    const departure = firstRow(context, 'departures'), now = saidNow(departure, context);
    const gate = module.props.gate ? escapeHTML(module.props.gate) : escapeHTML(departure[2]);
    // v24237 — the status word takes the status colour, the gate line the
    // screen's white: a status colour belongs to a status word only
    return '<div class="preview-panel mod-fill mod-center gf-panel' + surfaceClass(module) + '" data-fit><small class="gf-status ' + now.tint + '">' + escapeHTML(now.value) + '</small>' +
      '<h1 class="mod-huge">' + escapeHTML(departure[0]) + '</h1><h2 class="gf-dest">' + escapeHTML(departure[1]) + '</h2>' +
      '<p class="gf-gate">' + escapeHTML(T('gateWord', context)) + ' ' + gate + ' · ' + escapeHTML(displayTime(departure[3], context)) + '</p></div>';
  }

  function boardingStateContent(module, context) {
    const departure = firstRow(context, 'departures');
    const text = module.props.body
      ? typed(module, 'body', context)
      : escapeHTML(departure[0]) + ' · ' + escapeHTML(saidNow(departure, context).value) + ' · ' + escapeHTML(T('gateWord', context)) + ' ' + escapeHTML(departure[2]);
    return '<div class="mod-band" data-fit>' + text + '</div>';
  }

  function claimHeroContent(module, context) {
    const arrival = firstRow(context, 'arrivals');
    return '<div class="preview-panel mod-fill mod-center bh-panel" data-fit><small class="bh-label">' + escapeHTML(TU('greetBags', context)) + ' · ' + escapeHTML(statusText(arrival[4], context)) + '</small>' +
      '<h2 class="bh-flight">' + escapeHTML(arrival[0]) + ' · ' + escapeHTML(arrival[1]) + '</h2>' +
      '<div class="mod-belt"><small>' + escapeHTML(TU('colBelt', context)) + '</small><div>' + escapeHTML(arrival[2]) + '</div></div></div>';
  }

  function messageContent(module, context, fallbackTitle, fallbackBody) {
    // the fallbacks are store keys; a body may carry a {token} for the data
    const title = module.props.title ? typed(module, 'title', context) : resolveTokens(T(fallbackTitle, context), context);
    const body = module.props.body ? typed(module, 'body', context) : resolveTokens(TF(fallbackBody, context, { BELT: '{arrival.belt}' }), context);
    return '<div class="mod-band" data-fit><b>' + title + '</b><span>' + body + '</span></div>';
  }

  // ── CHECK-IN: ONLY WHAT IS KNOWN (v24278) ───────────────────────────────
  // A check-in screen named Air Canada when nobody had picked an airline,
  // put the first departure of any airline under that name, called every
  // counter open, and gave a waiting time that nothing measures. Now:
  //   - the airline is the one staff picked (props.airline, its two-letter
  //     code; an older design may hold a name, shown as it was typed). None
  //     picked is all the airlines, under the name of the airport;
  //   - the flights are the next departures of that airline, from the rows of
  //     the screen, and a line of the store says when there are none;
  //   - the counters are the ones staff gave (counterFrom to counterTo; the
  //     count of an older design is 1 to n), closed where staff closed them
  //     (closedCounters);
  //   - a line about the queue is what staff typed. With nothing typed it is
  //     not drawn: the editor alone shows where it goes, with no number.
  const COUNTERS_MAX = 12;       // on one screen (the server keeps the same)
  const CHECKIN_FLIGHTS_MAX = 8;

  /** null for all the airlines, else { code, name } (code '' for a typed name). */
  function airlineOf(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) return null;
    const code = text.toUpperCase();
    if (/^([A-Z]{2}|[A-Z][0-9]|[0-9][A-Z])$/.test(code)) {
      const name = page ? ownValue(page.FIDS_SHARED_AIRLINE, code) : undefined;
      return { code: code, name: typeof name === 'string' ? name.trim() : '' };
    }
    return { code: '', name: text };
  }

  /** The rows of an airline: every flight the boards show under its name, the
      ones its partners fly for it too (the same name under another code). A
      typed name that no airline has filters nothing. */
  function rowsOfAirline(rows, airline) {
    if (!airline) return rows;
    if (airline.code) return rows.filter(function (row) { return airlineCode(row[0]) === airline.code || (!!airline.name && airlineFromFlight(row[0]).name === airline.name); });
    const wanted = airline.name.toLowerCase();
    const names = page && page.FIDS_SHARED_AIRLINE || {};
    if (!Object.keys(names).some(function (code) { return String(names[code]).trim().toLowerCase() === wanted; })) return rows;
    return rows.filter(function (row) { return airlineFromFlight(row[0]).name.toLowerCase() === wanted; });
  }

  function counterNumber(value) {
    const number = Math.round(Number(value));
    return value !== undefined && value !== null && value !== '' && number >= 1 && number <= 99 ? number : null;
  }

  /** The counters of the screen, { from, to }: 12 at most. */
  function counterRange(props) {
    let from = counterNumber(props.counterFrom);
    let to = counterNumber(props.counterTo);
    if (from === null && to === null) return { from: 1, to: Math.min(8, Math.max(2, Math.round(Number(props.counters)) || 4)) };
    if (from === null) from = Math.max(1, to - COUNTERS_MAX + 1);
    if (to === null) to = from;
    if (to < from) { const first = to; to = from; from = first; }
    return { from: from, to: Math.min(to, from + COUNTERS_MAX - 1) };
  }

  // Did staff say which counters? With none chosen a TV has no counter strip
  // (the flights take its place) and the editor asks: 1 to 4 was a guess.
  function countersChosen(props) {
    return !!props && (counterNumber(props.counterFrom) !== null || counterNumber(props.counterTo) !== null || counterNumber(props.counters) !== null);
  }

  // ── CHECK-IN: A SISTER OF THE GATE AND THE FLIGHT LIST (v24277) ──────────
  // The screen hangs beside the boards, so it is drawn with what they are
  // drawn with: the typeface and the languages of the airport, the band of
  // the gate sign in the colours of the airline (with no airline, the band of
  // the departures list), the rows and the status colours of that list, the
  // cards of the gate, and the winter snow in December.
  //
  // What is in a file both pages load is read from it (shared-names.js,
  // board-strings.js, css/font.css, the art). What the boards keep inside
  // fids-core.js, which is far too big for a TV stick to load for this, is
  // copied below; tests/studio-checkin-look.test.js holds every copy equal.

  // The carrier colours of the gate sign: the colour of the tab at its right
  // (AIRLINE_ACCENT), then its dark (BANNER_COLOR_SPEC with
  // data/airline-colors.js over it), where it has one.
  const CK_COLOURS = Object.freeze({
    '0N': '#B01117', '2L': '#CF0018', '3H': '#231F20 #231F20', '3U': '#D8000F', '4C': '#1B0088 #1B0088', '4N': '#F47B21 #0F2A55', '4T': '#222832 #1C2026',
    '4Y': '#003E7B', '5J': '#FEEC68', '5T': '#BA0C2F #BA0C2F', '6E': '#001B94', '8P': '#0C3473', '9E': '#003366', '9K': '#1F4FA2 #1F4FA2', '9L': '#D82F2E',
    '9M': '#D42E12 #B52720', '9X': '#ED030F', A3: '#002677', AA: '#0078D2 #101820', AC: '#D82F2E #0A0A0A', AD: '#040042', AF: '#051039 #051039', AH: '#E2231A',
    AI: '#C82E32', AK: '#E32526', AM: '#0B2343 #0B2343', AN: '#313E64 #0C233F', AR: '#0078BE', AS: '#01426A #01426A', AT: '#C20831 #690A22', AV: '#FF0000 #202020',
    AY: '#0C0243', AZ: '#0171CF', B6: '#003876 #003876', BA: '#2E5DA4 #075AAA', BF: '#00ACE7', BG: '#00803E', BI: '#645138 #412D12', BQ: '#1F5FBF #1B2A4A',
    BR: '#00A64F', BT: '#152649', BW: '#813F98', BY: '#70CBF4', CA: '#002569', CI: '#3E62AD', CJ: '#2E5DA4', CM: '#0032A0 #0032A0', CS: '#FF0000', CX: '#005D63',
    CZ: '#0093D0', D7: '#E32526 #8D1414', D8: '#EB0324', DE: '#F08200', DI: '#EB0324', DL: '#003366 #003366', DM: '#520E77 #520E77', DY: '#EB0324', EC: '#FF6600',
    EI: '#006472', EK: '#D71921 #D71921', ET: '#5E8F4D', EW: '#B4175E', EY: '#C4921B', F8: '#7AFF94 #1C1C1C', F9: '#0F6744 #0E5FB0', FB: '#DCDDDE', FC: '#007DC8',
    FD: '#E32526 #8D1414', FI: '#001B71', FJ: '#473729', FR: '#073590', G3: '#FF7020', G4: '#1166FF', G6: '#001A2A #001A2A', GA: '#008B99', GF: '#A38E5D',
    GM: '#FF0000', GS: '#ED1C24', H2: '#50015C', H8: '#50015C', HA: '#4B2D89 #4B286D', HF: '#027031 #027031', HO: '#7C0044', HU: '#E60012', HV: '#05CE78',
    HX: '#DA2129', HY: '#254A88', I2: '#D71920', IB: '#DC1C2E #D7192D', JD: '#EA4237', JJ: '#1B0088', JL: '#CC0000', JQ: '#FF5115', JU: '#0C2752',
    JV: '#910028 #910028', JX: '#996A4E', KC: '#1C2B4F', KE: '#051766', KG: '#004B85 #072F67', KL: '#00A1DE #003876', KM: '#AA0000', KP: '#6C321A #6C321A',
    KQ: '#ED1C24', KU: '#1C2A5B', KX: '#419629', LA: '#1B0088 #1B0088', LF: '#003082 #003082', LH: '#0A1D3D #05164D', LL: '#00B7C8', LM: '#E2241C', LO: '#252668',
    LS: '#E2231A', LX: '#E60005', LY: '#1B358F', ME: '#007B5E', MF: '#008CD5', MH: '#174887', MO: '#250E5C #10243F', MQ: '#0078D2', MS: '#00265D', MU: '#1B1D80',
    MX: '#001633', N0: '#20417C', NH: '#0B318F', NO: '#279BD4', NZ: '#231F20', OB: '#0D2B60 #0D2B60', OH: '#0078D2', OM: '#164194', OO: '#1C4E9C', OS: '#D81E05',
    OU: '#19386E', OZ: '#D60815', P6: '#1F5FBF', PB: '#183677 #183677', PC: '#FDC33C', PD: '#254D87 #152C53', PK: '#064D2F', PR: '#001F60', PT: '#0078D2',
    PX: '#D83A4E', Q6: '#000000', QF: '#DF0000', QK: '#D82F2E #0A0A0A', QN: '#62142E', QR: '#5C0931 #5C0931', QS: '#004289', QX: '#01426A', QZ: '#E32526',
    RJ: '#6B6969', RK: '#073590', RO: '#1E3A5F', RV: '#D82F2E #0A0A0A', S4: '#002857', SA: '#003DA5', SB: '#353E75', SG: '#E51937', SK: '#000066', SN: '#E5002B',
    SP: '#183677 #183677', SQ: '#FCB130', SV: '#0A6937', SY: '#034484', TB: '#70CBF4', TG: '#330066', TK: '#C8102E', TN: '#2DCCD3', TO: '#05CE78', TP: '#46A41A',
    TR: '#FFE900', TS: '#00B3F0 #0F4C81', U2: '#FF6600', UA: '#0033A0 #0033A0', UL: '#B5D5F1', UP: '#1F6BA6', UX: '#2D69E1', VA: '#E10A0A', VJ: '#D91A21 #6F0000',
    VL: '#05164D #05164D', VN: '#005E80', VS: '#DA0530', VY: '#FFCC00', W4: '#D3007F', W6: '#D3007F', WB: '#005DAF', WG: '#F7941D #0B1F3A', WK: '#CF0A2C',
    WL: '#0A2D79 #0A2D79', WN: '#304CB2 #304CB2', WP: '#CD342B', WR: '#00B2A9', WS: '#00B2A9 #003366', WT: '#CD342B #CD342B', WY: '#00728E', X3: '#70CBF4',
    XC: '#EB2227', XP: '#502E90', XQ: '#EE5F2A', XR: '#EB2227', XY: '#00BBB4', Y4: '#000000', YN: '#272626 #272626', YP: '#0B3D91 #1C3050', YV: '#13294B',
    Z0: '#20417C', ZH: '#CC0327', ZL: '#003F74', ZX: '#D82F2E'
  });
  // The cards of the gate sign of each airline: the plate, the colour of the
  // discs, the ink on them, the emblem in the first disc, the line under the
  // labels (_gateCardPaint, _gateColumnLook, _gateOrbParts, the third colour of
  // data/airline-colors.js). A point, or nothing more, is the rule: the plate of
  // fine lines in a shade of its colour, discs in its colour, white ink, its
  // tile of shared-names.js filling the disc, a line in its colour. An emblem:
  // F fills the disc, M stands inside it in its own colours, I inside it in
  // white, E and W the same two from edge to edge, O has a ring of its own for
  // the edge; then its file (.svg, and ~ is the folder of the tiles), or with no
  // file its emblem of shared-names.js. A dash: none, its code in letters.
  const CK_GATE = Object.freeze({
    '0N': '. #FFFFFF #B01117', '2L': '. #FFFFFF #CF0018 M/logos/symbols/airlines/2L',
    '3H': '. #FFFFFF #F1471D F/logos/airlines/canadian-regional/airinuit-emblem #4A4A4D', '3U': 'black-faint-waves',
    '4C': '. #FFFFFF #1B0088 M/logos/symbols/airlines/LA', '4N': '. . #0F2A55 F', '4T': '. #FFFFFF #222832 . #3FB3E2', '4Y': '. #FFFFFF #003E7B M',
    '5J': 'grey-wave . #1B2430', '5T': '. . . F', '6E': '. #FFFFFF #001B94 M/logos/symbols/airlines/6E', '8P': 'grey-wave . . F',
    '9E': 'dl-waves #E01933 . F/logos/airlines/us-major/delta-glossy-orb.png?v=23225', '9K': 'grey-wave #A6D5EC #1F4FA2 . #A6D5EC',
    '9L': 'ac-front-black . . I/logos/airlines/canadian/AC.TO', '9M': 'black-faint-waves . . . #927635', '9X': 'grey-wave . . I', A3: 'grey-wave',
    AA: 'aa-gradient #FFFFFF #0078D2 M', AC: 'ac-front-black . . I/logos/airlines/canadian/AC.TO', AD: 'grey-wave',
    AF: 'af-navy-lines #FFFFFF #051039 M/logos/airlines/european/air-france-emblem.svg?v=2', AH: 'grey-wave', AI: 'black-faint-waves', AK: 'grey-wave',
    AM: '. #FFFFFF #0B2343 M/logos/symbols/airlines/AM', AN: '. #FFFFFF #313E64 M/logos/airlines/us-regional/advanced-air-symbol-blue.png #97BEE5',
    AR: 'grey-wave . . I/logos/symbols/airlines/AR', AS: 'teal-gold . . F~ASA-orb-glossy', AT: 'black-faint-waves . . . #B49360', AV: 'grey-wave', AY: 'grey-wave',
    AZ: 'black-faint-waves', B6: 'grey-wave', BA: '. #FFFFFF #2E5C99 M/logos/airlines/european/british-airways-speedmarque', BF: 'grey-wave . #1B2430',
    BG: 'black-faint-waves', BI: 'black-faint-waves . . . #FFE600', BQ: 'black-faint-waves', BR: 'brown-layers', BT: '. #CDDA32 #152649', BW: '. #FFFFFF #813F98 M',
    BY: 'grey-wave . #1B2430', CA: '. #C6C6D1 #002569', CI: 'black-faint-waves', CJ: '. #FFFFFF #2E5C99 M/logos/airlines/european/british-airways-speedmarque',
    CM: 'grey-wave', CS: '. . . M', CX: 'brown-layers', CZ: 'grey-wave', D7: 'grey-wave', D8: 'grey-wave . . -', DE: 'black-faint-waves . #111111', DI: 'grey-wave',
    DL: 'dl-waves #E01933 . F/logos/airlines/us-major/delta-glossy-orb.png?v=23225', DM: '. #FFFFFF #520E77 M #FEC404', DY: 'grey-wave', EC: 'grey-wave . #1B2430',
    EI: 'brown-layers', EK: 'black-fine-lines', ET: '. #FFFFFF #2E7D32 M/logos/symbols/airlines/ET', EW: 'black-faint-waves', EY: 'grey-wave #BD8B13',
    F8: 'ac-lines-plate . #1C1C1C -', F9: 'black-faint-waves . . I', FB: '. . #1B2430', FC: 'grey-wave', FD: 'grey-wave',
    FI: '. #FFFFFF #001B71 M/logos/airlines/european/icelandair-fin', FJ: '. #FFFFFF #473729 M/logos/symbols/airlines/FJ',
    FR: '. . #F1C933 M/logos/symbols/airlines/FR', G3: 'grey-wave . #1B2430', G4: 'black-faint-waves', G6: '. #FFFFFF #0096DB . #0096DB', GA: 'grey-wave',
    GF: 'grey-wave', GM: '. . . M', GS: 'grey-wave', H2: 'grey-wave', H8: 'grey-wave', HA: '. #FFFFFF #4B2D89 M', HF: 'black-faint-waves . . . #BF5613',
    HO: '. #FFFFFF #7C0044', HU: 'black-faint-waves', HV: 'grey-wave . #1B2430', HX: 'black-faint-waves #E60012', HY: '. #F8DA55 #254A88',
    I2: 'black-faint-waves #DC1C2E', IB: 'black-faint-waves', JD: 'grey-wave #ED1C24', JJ: '. #FFFFFF #1B0088 M/logos/symbols/airlines/LA',
    JL: 'black-faint-waves #E50012', JQ: 'grey-wave #FF5111', JU: '. #FFFFFF #0C2752 M/logos/symbols/airlines/JU', JV: '. #FFFFFF #910028',
    JX: '. #FFFFFF #996A4E M/logos/symbols/airlines/JX', KC: '. #FFFFFF #1C2B4F M/logos/symbols/airlines/KC',
    KE: 'grey-wave #FFFFFF #051766 O/logos/symbols/airlines/KE', KG: 'black-faint-waves . . . #52A221', KL: 'brown-waves #009FD9 #072B45', KM: 'black-faint-waves',
    KP: '. #FFFFFF #6C321A . #F2A41E', KQ: 'black-faint-waves', KU: '. #FFFFFF #1C2A5B M/logos/symbols/airlines/KU', KX: 'grey-wave',
    LA: '. #FFFFFF #1B0088 M/logos/symbols/airlines/LA', LF: 'grey-wave . . . #0097D9', LH: 'gold-wave . . W/logos/symbols/airlines/LH', LL: 'grey-wave . #1B2430 F',
    LM: 'grey-wave', LO: 'grey-wave #FFFFFF #252668 E/logos/symbols/airlines/LO', LS: 'grey-wave', LY: '. #FFFFFF #1B358F M', ME: 'black-faint-waves',
    MF: 'grey-wave . . I/logos/symbols/airlines/MF', MH: '. #FFFFFF #174887 M/logos/symbols/airlines/MH', MO: 'grey-wave',
    MQ: 'aa-gradient #FFFFFF #0078D2 M/logos/airlines/us-major/american-flight-symbol', MS: 'grey-wave', MX: 'grey-wave', N0: 'grey-wave #C0DBF9 #20417C',
    NH: 'grey-wave', NO: 'grey-wave', NZ: '. . . F~NZ-Emblem', OB: 'grey-wave', OH: 'aa-gradient #FFFFFF #0078D2 M/logos/airlines/us-major/american-flight-symbol',
    OM: 'grey-wave', OO: 'black-faint-waves', OS: 'black-faint-waves', OU: 'grey-wave', OZ: '. #FFFFFF #E60013 M/logos/symbols/airlines/OZ', P6: 'black-faint-waves',
    PB: '. #FCA404 #183677 I~PB-arrow.svg?v=3', PC: 'grey-shapes . #323A47', PD: 'pd-lines-gray #FFFFFF #152C53 M/logos/airlines/canadian/porter/porter-p-navy',
    PK: 'grey-wave', PR: '. #FFFFFF #001F60 M/logos/symbols/airlines/PR', PT: 'aa-gradient #FFFFFF #0078D2 M/logos/airlines/us-major/american-flight-symbol',
    PX: 'grey-wave', Q6: 'grey-wave . . F~VOI', QF: 'black-faint-waves . . I/logos/symbols/airlines/QF-mono', QK: 'ac-front-black . . I/logos/airlines/canadian/AC.TO',
    QN: '. #FFFFFF #62142E', QR: 'wave #FFFFFF #5C0931', QS: 'grey-wave', QX: 'teal-gold . . F~ASA-orb-glossy', QZ: 'grey-wave', RJ: 'black-faint-waves',
    RK: '. . #F1C933 M/logos/symbols/airlines/FR', RO: 'grey-wave #FFFFFF #1E3A5F E/logos/symbols/airlines/RO',
    RV: 'ac-front-black . . I/logos/airlines/canadian/AC.TO', S4: 'grey-wave #6ECEF0 #002857', SA: 'grey-wave', SB: 'black-faint-waves #1D498A', SG: 'grey-wave',
    SK: 'grey-wave #2B3087', SN: 'black-faint-waves', SP: '. #FCA404 #183677 I~PB-arrow.svg?v=3', SQ: '. #1D4886', SV: 'black-faint-waves', SY: 'grey-wave',
    TB: 'grey-wave . #1B2430', TG: '. #FFFFFF #330066 M/logos/symbols/airlines/TG', TK: '. . . F/logos/symbols/airlines/TK', TN: 'grey-wave . #1B2430',
    TO: 'grey-wave . #1B2430', TP: 'grey-wave', TR: 'black-faint-waves . #000000', TS: 'ts-wing . . M~TSC-star-white', U2: 'grey-wave . #1B2430',
    UA: 'blue-modern . . F #69B3E7', UL: 'grey-wave . #1B2430', UP: 'black-faint-waves', UX: 'black-faint-waves . . I/logos/symbols/airlines/UX',
    VA: 'black-faint-waves', VJ: 'black-faint-waves . . . #FBB612', VL: '. #FFAD00 #05164D . #6E8BB7', VN: 'black-faint-waves',
    VS: 'black-faint-waves . . M/logos/symbols/airlines/VS', VY: 'grey-shapes . #4D4D4D', W4: 'black-faint-waves', W6: 'black-faint-waves', WB: '. #F9E20E #1C4E9D',
    WG: 'grey-wave . #1B2430', WK: 'black-faint-waves', WL: 'grey-wave . . . #65A050', WN: '. #FFFFFF #304CB2 M/logos/symbols/airlines/WN', WP: '. #FFFFFF #CD342B',
    WS: 'ws-arcs . . I/logos/symbols/airlines/WS-mono', WT: '. #FFFFFF #CD342B', WY: 'black-faint-waves', X3: 'grey-wave . #1B2430', XC: 'grey-wave', XP: '. . . M',
    XQ: 'grey-wave', XR: 'grey-wave', XY: 'grey-wave . #1B2430', Y4: 'grey-wave', YN: '. #FDD49A #272626 . #FDD49A', YP: 'grey-wave', YV: 'grey-wave',
    Z0: 'grey-wave #C0DBF9 #20417C', ZH: 'black-faint-waves', ZL: 'grey-wave', ZP: '. #FFFFFF #0033A1 E/logos/symbols/airlines/ZP',
    ZX: 'ac-front-black . . I/logos/airlines/canadian/AC.TO'
  });
  const CK_HOW = Object.freeze({ F: 'is-fill', M: 'is-mark', I: 'is-ink', E: 'is-full', W: 'is-full-ink', O: 'is-over' });
  // The plates (textures/): the file, the colour under it, the ink of the
  // words (a point: white), then of On time, Delayed and Cancelled
  // (css/display-overrides.css).
  const CK_PLATES = Object.freeze({
    'ac-front-black': 'ac-front-black.jpg?v=22905 #0B0E14', 'ac-lines-plate': 'ac-lines-plate.jpg?v=23130 #101214',
    'aa-gradient': 'plate-aa-gradient.jpg?v=23098 #7BA5BE #002745 #056F4A #B45309 #A51D1D', 'af-navy-lines': 'plate-af-navy-lines.jpg?v=24215 #051039',
    'black-faint-waves': 'plate-black-faint-waves.jpg?v=24155 #0E0F11', 'black-fine-lines': 'plate-black-fine-lines.jpg?v=24155 #161616',
    'blue-modern': 'plate-blue-modern.jpg?v=22904 #0B0E14', 'brown-layers': 'plate-brown-layers.jpg?v=24155 #291A0D', 'brown-waves': 'plate-brown-waves.jpg?v=24155 #2E1D0A',
    'dl-waves': 'plate-dl-waves.jpg?v=23112 #061152', 'gold-wave': 'plate-gold-wave.jpg?v=22904 #0B0E14 #12161D #056F4A #E8A400 #A51D1D',
    'grey-shapes': 'plate-grey-shapes.jpg?v=24155 #37343A . #5CDCAD #FBBF24 #FBB6B6', 'grey-wave': 'plate-grey-wave.jpg?v=24155 #3E403F . #34D399 #FBBF24 #FA9E9E',
    'pd-lines-gray': 'plate-pd-lines-gray.jpg?v=23128 #313C50', 'teal-gold': 'plate-teal-gold.jpg?v=22904 #0B0E14', 'ts-wing': 'plate-ts-wing.jpg?v=23003 #12192A',
    wave: 'plate-wave.jpg?v=22904 #0B0E14 #12161D #056F4A #E8A400 #A51D1D', 'ws-arcs': 'plate-ws-arcs.jpg?v=23021 #0E2438'
  });
  // The tabs of the labels that are not the colour of the airline with white
  // words: top, foot, words, and the line where it is another one.
  const CK_LABELS = Object.freeze({
    AC: '#CFCBC2 #B6B1A7 #14171B', QK: '#CFCBC2 #B6B1A7 #14171B', RV: '#CFCBC2 #B6B1A7 #14171B', WS: '#003366 #003366 #FFFFFF #FFFFFF', PD: '#F4EEE2 #E7DECB #152C53',
    F8: '#8CFF9E #6FE886 #0E1512', AF: '#FFF #EEF2F7 #051039', DL: '#003366 #003366 #FFFFFF #C8102E'
  });
  // The gates whose band has no folds in its paper.
  const CK_FLAT_BANDS = 'PD DL F8';
  // The lettering that stands alone on a light band (STAR_ALLIANCE_LOCKUP,
  // logos/airlines/star-lockups/), the files of carriers whose lettering
  // needs another cut there (BANNER_LIGHT_LOGO), and the carriers whose
  // lettering is their whole mark (_NO_BANNER_EMBLEM).
  const CK_LOCKUPS = 'AC MS LH UA TK SK OS LX A3 NZ CM SQ SN RV ZX 9L';
  const CK_LIGHT_ART = Object.freeze({
    '5T': '/logos/airlines/canadian-regional/canadian-north.svg',
    WR: '/logos/airlines/canadian/westjet-2025/WestJet-Encore-logo-colour.svg',
    YP: '/logos/airlines/canadian-regional/Perimeter_Aviation_Logo.svg',
    F8: '/logos/airlines/canadian/flair-mark-black.png',
    '4N': '/logos/airlines/canadian-regional/airnorth.svg',
    MO: '/logos/airlines/canadian-regional/calmair.svg',
    BQ: '/logos/airlines/canadian-regional/pascan-wordmark-color.svg',
    P6: '/logos/airlines/canadian-regional/pascan-wordmark-color.svg',
    '3H': '/logos/airlines/canadian-regional/airinuit.svg',
    BA: '/logos/airlines/european/british-airways-stacked.svg'
  });
  const CK_LETTERING_ALONE = 'PD';
  // v24310 - the airlines whose lettering is in the very colour they paint
  // things with: on that colour it is theirs in white (airlineLettering)
  const WHITE_ON_OWN = 'U2 EC HV TO EY G3 CS GM';
  // The fonts an airport may have (FIDS_APPROVED_FONT_STACKS); the board's own
  // is Orion Nord (FIDS_DEFAULT_FONT_KEY, v24298). The faces are css/font.css.
  const CK_FONTS = Object.freeze({
    'orion-nord': "'Orion Nord Text', -apple-system, BlinkMacSystemFont, sans-serif",
    'ac-heritage': "'AC Heritage 1965 Mixed', 'Orion Nord Text', -apple-system, BlinkMacSystemFont, sans-serif",
    cabinet: "'Cabinet Grotesk', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet-light': "'Cabinet Grotesk Light', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet-medium': "'Cabinet Grotesk Medium', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet-bold': "'Cabinet Grotesk Bold', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet-extrabold': "'Cabinet Grotesk Extrabold', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet-black': "'Cabinet Grotesk Black', -apple-system, BlinkMacSystemFont, sans-serif",
    bricolage: "'Bricolage Grotesque', -apple-system, BlinkMacSystemFont, sans-serif",
    'bricolage-semicond': "'Bricolage Grotesque SemiCond', -apple-system, BlinkMacSystemFont, sans-serif",
    'bricolage-cond': "'Bricolage Grotesque Cond', -apple-system, BlinkMacSystemFont, sans-serif",
    possibility: "'Possibility', 'Bricolage Grotesque', -apple-system, BlinkMacSystemFont, sans-serif",
    'ac-nord-display': "'AC Nord Display', 'AC Nord Text', -apple-system, BlinkMacSystemFont, sans-serif",
    'ac-nord-text': "'AC Nord Text', -apple-system, BlinkMacSystemFont, sans-serif",
    'ac-nord-display-regular': "'AC Nord Display Regular', 'AC Nord Display', sans-serif",
    'ac-nord-display-medium': "'AC Nord Display Medium', 'AC Nord Display', sans-serif",
    'ac-nord-display-bold': "'AC Nord Display Bold', 'AC Nord Display', sans-serif",
    'ac-nord-display-heavy': "'AC Nord Display Heavy', 'AC Nord Display', sans-serif",
    'ac-nord-text-light': "'AC Nord Text Light', 'AC Nord Text', sans-serif",
    'ac-nord-text-regular': "'AC Nord Text Regular', 'AC Nord Text', sans-serif",
    'ac-nord-text-italic': "'AC Nord Text Italic', 'AC Nord Text', sans-serif",
    'ac-nord-text-medium': "'AC Nord Text Medium', 'AC Nord Text', sans-serif",
    'ac-nord-text-bold': "'AC Nord Text Bold', 'AC Nord Text', sans-serif",
    'ac-nord-text-heavy': "'AC Nord Text Heavy', 'AC Nord Text', sans-serif"
  });
  // The airports whose mark the gate sign has (gids.html .octb-apmark); the
  // others have their code in letters there.
  const CK_AIRPORT_MARKS = Object.freeze({ YQM: '/logos/airports/mark-CYQM-colour.svg', SYD: '/logos/airports/mark-YSSY-colour.svg' });
  // The ground of a whole row, by its status, as the departures list paints it
  // (css/flight-display.css, css/display-overrides.css); any other status is a
  // plain row in the colours of the list.
  const CK_STATE = Object.freeze({ 'Final call': 'final', 'Gate closed': 'shut', 'Departed': 'shut', 'Delayed': 'late', 'Cancelled': 'off', 'Diverted': 'away' });
  // The looks of the departures list for an airport with no palette of its own
  // (css/flight-display.css, css/display-overrides.css): the two rows, what is
  // behind them, their ink.
  const CK_LOOKS = Object.freeze({ 'tus-teal': '#1E7EB8 #2DA4C4 #0D4D8B #FFFFFF', 'tus-teal-deep': '#117C8A #2DA4C4 #0A5563 #FFFFFF', mist: '#E7E3DD #DDD7D0 #C7D2DD #16283C' });
  // The countries with no winter snow in December (_fidsChristmasOn). A design
  // does not always say its country: the airports with the snow are then those
  // with New Year below, but for these two short lists.
  const CK_NO_CHRISTMAS = 'AE BH KW OM QA SA DZ MA TN EG ET IL TR CN JP TH VN TW IR AF LY MV YE';
  // New Year, 31 December and 1 January: the countries without it
  // (_fidsNewYearOn), and the airports of the boards that have it whose country
  // a design does not say (every one but those of Canada and the United States,
  // which ckCountry knows).
  const CK_NO_NEW_YEAR = 'EG ET IL IN LK OM QA SA PK IR AF';
  const CK_SNOW_ONLY = 'BLR BOM CMB DEL ISB';
  const CK_YEAR_ONLY = 'ADB ALG AUH BAH BKK CAN CMN DMK DWC DXB HAN HND IST ITM KIX KWI NRT PEK PKX PVG SAW SHA TAO TPE TUN';
  const CK_NEW_YEAR_AT = 'ABV ABZ ACE ADB AEP AGP AKL ALC ALG AMM AMS ARN ATH AUA AUH BAH BCM BCN BDS BER BFS BGY BHD BHX BIO BKK BLL BLQ BMA BNE BOG BOJ BRS BRU BSL BUD BVA ' +
    'CAN CBR CDG CFN CFU CGH CGK CIA CLJ CMN CPH CPT CUN CWL DMK DND DUB DUS DWC DXB EDI EMA EXT EZE FAO FCO FLR FRA GCI GCM GIG GLA GMP GRO GRU GUA GVA ' +
    'HAJ HAM HAN HBA HEL HKG HND IBZ ICN INV IOM IST ITM JER JNB KEF KGL KIN KIR KIX KRK KUL KWI LBA LCA LCJ LCY LDY LGW LHR LIM LIN LIS LOS LPB LPL LST ' +
    'LTN LUX LYS MAD MAN MBJ MEL MEX MLA MNL MRS MUC MXP NAP NAS NBO NCE NCL NRT NTE OPO ORK ORY OSL OTP PDL PEK PKX PMI POS PRG PSA PUJ PVG PVR REU RIX ' +
    'RMO RMU SAL SAW SCL SCQ SDU SHA SIN SJD SJO SNN SOF SOU SPU STN STR SVQ SXM SYD TAO TIA TLS TPE TRS TUN VCE VIE VLC VRA VRN WAW ZAG ZRH';
  const CK_NEW_YEAR_ART = '/holidays/new-year/';

  // ── THE AIRPORT'S OWN RECORD: its languages, its typeface, its logo and the
  // colours of its rows, from the address the boards read it at. It is asked
  // for when a check-in screen is first drawn, kept ten minutes, and the page
  // draws again when it comes in or has changed (both pages draw on resize).
  // With no answer the screen has what a board has with no record.
  const CK_RECORDS = 'https://fids-proxy.n-leblanc1984.workers.dev/api/airport-config/';
  const CK_RECORD_MS = 10 * 60000;
  const ckRecords = Object.create(null);
  function airportRecord(iata) {
    const code = String(iata || '').toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(code)) return {};
    const kept = ckRecords[code] || (ckRecords[code] = { record: null, next: 0 });
    if (page && page.document && typeof page.fetch === 'function' && Date.now() >= kept.next) {
      kept.next = Date.now() + CK_RECORD_MS;
      try {
        kept.asked = Promise.resolve(page.fetch(CK_RECORDS + code, { cache: 'no-store' })).then(function (response) {
          if (response && response.ok) return response.json();
          if (response && response.status === 404) return {};
          throw new Error('no answer');
        }).then(function (record) {
          if (!record || typeof record !== 'object' || Array.isArray(record)) return;
          const was = JSON.stringify(kept.record || {});
          kept.record = record;
          if (JSON.stringify(record) !== was) ckDrawAgain();
        }).catch(function () {
          kept.next = Date.now() + 60000;
          // (v24308: a logo that waited for it is drawn without it, once)
          if (!kept.record && !kept.failed) { kept.failed = true; ckDrawAgain(); }
        });
      } catch (error) { kept.next = Date.now() + 60000; kept.failed = true; }
    }
    return kept.record || {};
  }
  // Read again now: the server named languages that this page does not know of.
  function airportRecordAgain(iata) {
    const code = String(iata || '').toUpperCase();
    if (ckRecords[code]) ckRecords[code].next = 0;
    airportRecord(code);
    return Promise.resolve(ckRecords[code] && ckRecords[code].asked);
  }
  // THE LANGUAGES THE SCREEN OF A DESIGN SHOWS: its own, else those of its
  // airport, French first in Quebec. A drawn design that names all nine has
  // none of its own. Words staff type are needed in these and no others
  // before the design goes on a TV (missingWords in studio.js, and
  // studioMissingWords in fids-proxy.js, which holds the same rule).
  function languagesOf(doc, iata) {
    const code = iata || doc && doc.airport && doc.airport.iata || '';
    const named = doc && doc.base ? doc.changes && doc.changes.langs : doc && doc.languages && doc.languages.enabled;
    const own = Array.isArray(named) && named.length < Strings.LANGS.length ? named.filter(Strings.isLang) : [];
    return own.length ? Strings.frenchFirst(own, code) : Strings.pairLangs(Strings.resolveLangs({ iata: code, configured: airportRecord(code).langs }).langs, code);
  }
  // whether the record of an airport is in, with something in it or not
  function ckKnown(iata) { const kept = ckRecords[String(iata || '').toUpperCase()]; return !!(kept && kept.record); }
  // Both pages draw again on resize: something the screen is drawn from came in.
  function ckDrawAgain() {
    if (page && typeof page.dispatchEvent === 'function' && typeof page.Event === 'function') page.dispatchEvent(new page.Event('resize'));
  }

  // ── THE COLOURS OF ITS LOGO, read as the flight list reads them
  // (js/airport-colours.js): null while the logo is read, and for a logo with
  // no colours of its own.
  const ckPalettes = Object.create(null);
  function ckPalette(iata) {
    const code = String(iata || '').toUpperCase();
    const logo = airportRecord(code).logo;
    const url = logo && typeof logo.url === 'string' ? logo.url : '';
    if (!Colours || !url || !page || !page.document || typeof page.Image !== 'function') return null;
    const key = code + '|' + url;
    const before = ckPalettes[key];
    if (!before || before.next && Date.now() >= before.next) {
      const kept = Colours.kept(code, url), tries = before ? before.tries + 1 : 0;
      ckPalettes[key] = { four: kept, tries: tries, next: 0 };
      if (!kept) Colours.read(code, url, function (four, from) {
        // the read of another logo of this airport was under way: asked again
        if (from !== url) { delete ckPalettes[key]; ckDrawAgain(); return; }
        ckPalettes[key].four = four || null;
        if (four) ckDrawAgain();
        // not read (a TV that starts before its network), or a logo with no
        // colours: asked again after a minute, then less and less often
        else ckPalettes[key].next = Date.now() + Math.min(600000, 60000 * Math.pow(2, tries));
      });
    }
    return ckPalettes[key].four;
  }

  // ── THE SHAPE OF ITS LOGO: how wide it is for its height, known once the
  // picture is in. The light of the band is as wide as the logo.
  const ckShapes = Object.create(null);
  let ckShapesKnown = 0;
  function ckShape(src) { return ckShapes[src] || 1; }
  if (page && page.document && typeof page.document.addEventListener === 'function') page.document.addEventListener('load', function (event) {
    const picture = event.target;
    if (!picture || picture.tagName !== 'IMG' || !picture.closest || !picture.closest('.ck-head.is-airport .ck-apmark')) return;
    const src = picture.getAttribute('src'), shape = picture.naturalWidth / picture.naturalHeight;
    if (!(shape > 0) || !Number.isFinite(shape) || Math.abs(shape - ckShape(src)) < 0.01) return;
    ckShapes[src] = shape;
    ckShapesKnown += 1;
    ckDrawAgain();
  }, true);
  // All a picture of a check-in screen is drawn from that comes in after it:
  // the small pictures are drawn again when this is another one.
  function airportLook(iata) {
    const record = airportRecord(iata);
    return JSON.stringify([record, ckPalette(iata), ckShapesKnown]);
  }

  // ── TWO LANGUAGES AT A TIME, as the boards: the pair the player gives (the
  // TV's own, the design's or the airport's); in the editor and the small
  // pictures the airport's pair, or the one language being looked at when it
  // is not one of the two.
  function ckLangs(context) {
    const given = (Array.isArray(context.languages) ? context.languages : []).filter(function (code) { return Strings && Strings.isLang(code); });
    return given.length ? given.slice(0, 2) : [langOf(context)];
  }
  // the first of the two: the clock is written its way, as on the boards
  function ckLead(context) { return ckLangs(context)[0]; }
  function airportPair(context) {
    const lang = langOf(context);
    const iata = context.airport && context.airport.iata;
    if (!Strings || !Strings.resolveLangs) return [lang];
    const own = Strings.pairLangs(Strings.resolveLangs({ iata: iata, configured: airportRecord(iata).langs }).langs, iata);
    return own.indexOf(lang) === -1 ? [lang] : own;
  }
  // The context in another language: its words, its date and its clock.
  function ckIn(context, lang) {
    const clock = context.clock || {};
    if (lang === langOf(context)) return Object.assign({}, context, { language: lang });
    return Object.assign({}, context, { language: lang, clock: Object.assign({}, clock, { date: ckDate(context, lang), time: ckClock(context, lang) }) });
  }
  function ckHalves(list) {
    const seen = {};
    return list.filter(function (half) {
      const key = String(half.html || '').toLowerCase();
      if (!key || seen[key]) return false;
      seen[key] = true;
      return true;
    });
  }
  // a word of the store in each language, a word that is the same in both once
  function ckWord(key, context, fields) {
    return ckHalves(ckLangs(context).map(function (lang) {
      const word = Strings ? Strings.bs(key, lang) : '';
      return { lang: lang, key: key, text: fields ? Strings.fill(word, fields, true) : word, html: escapeHTML(fields ? Strings.fill(word, fields, true) : word) };
    }));
  }
  // what staff typed, in each language it was typed in, its tokens filled in
  // (langs: which of them, when another line has to say the same)
  function ckTyped(value, context, langs) {
    const typed = typedLangs(value);
    const said = typed.length ? langs || spokenOf(typed, ckLangs(context), context) : ckLangs(context);
    return ckHalves(said.map(function (lang) {
      const own = ckIn(context, lang);
      const text = wordsFor(value, own);
      const html = text ? resolveTokens(text, own) : '';
      // on a screen that reads from the right, words that read from the left
      return { lang: lang, text: text, html: html && context.direction === 'rtl' && wayOf(lang) === 'ltr' ? '<bdi dir="ltr">' + html + '</bdi>' : html };
    }));
  }
  // side by side with the bar of the boards between, or one over the other
  function ckSide(halves, cls) {
    return halves.map(function (half) { return Strings.half(half.lang, half.html, 'ck-half' + (cls ? ' ' + cls : ''), { key: half.key }); }).join(Strings ? Strings.SEP_HTML : ' ');
  }
  function ckStack(halves, cls) {
    return halves.map(function (half) { return Strings.half(half.lang, half.html, 'ck-half ck-line-half' + (cls ? ' ' + cls : ''), { key: half.key }); }).join('');
  }

  function ckDate(context, lang) {
    if (lang === langOf(context) && context.clock && context.clock.date) return context.clock.date;
    const zone = context.airport && context.airport.timezone;
    const now = new Date(Number.isFinite(context.nowMs) ? context.nowMs : Date.now());
    return Strings ? Strings.date(now, lang, { weekday: 'long', month: 'long', day: 'numeric' }, zone || undefined) : '';
  }
  // the day in both languages, as on the boards: Dimanche 20 décembre
  function ckDays(context) {
    return ckHalves(ckLangs(context).map(function (lang) {
      const said = ckDate(context, lang), date = said.charAt(0).toUpperCase() + said.slice(1);
      return { lang: lang, text: date, html: escapeHTML(date) };
    }));
  }
  // v24333 - TWO LANGUAGES TOGETHER on any other screen (studio-schema.js bothOf):
  // the first of the screen, and the one it has turned to; while that is the first,
  // the second. So a screen of two languages stands still, and one of three says
  // each of them beside the first.
  function pairLangs(context) {
    const all = (Array.isArray(context.turns) && context.turns.length ? context.turns : Array.isArray(context.languages) ? context.languages : []).filter(function (code) { return Strings && Strings.isLang(code); });
    const now = langOf(context), first = all[0] || now, other = now !== first ? now : all[1];
    return other && other !== first ? [first, other] : [first];
  }
  // which way a part is read that says both
  function bothWay(context) { return wayOf(pairLangs(context)[0]); }
  function pairIn(context, lang) { return Object.assign({}, ckIn(context, lang), { direction: wayOf(lang) }); }
  // the context in each of them, and what that one says: { html, halves }
  function inPair(context, pair, say) { return ckHalves(pair.map(function (lang) { const its = say(ckIn(context, lang)) || ''; return { lang: lang, text: its.text === undefined ? String(its) : its.text, html: its.html === undefined ? escapeHTML(its) : its.html }; })); }
  function pairHTML(halves, way) { return way === 'under' ? ckStack(halves) : halves.length > 1 ? '<span class="fx-pair">' + ckSide(halves) + '</span>' : ckSide(halves); }
  // Beside each other while they can be read so: where one under the other they are
  // a good deal larger, they stand so, and never on two lines with the bar at the
  // end of one. Words on lines of their own always do: the end of one language
  // would run into the start of the other.
  // (its: high, the height there is; caps and airy, how their letters are drawn;
  // wraps, whether one language may take more lines than one)
  function pairWay(way, halves, size, width, its) {
    if (way !== 'side' || halves.length < 2) return way;
    if (halves.some(function (half) { return /\n/.test(String(half.text).trim()); })) return 'under';
    const how = its || {}, wide = halves.map(function (half) { return ckEms(how.caps ? String(half.text).toLocaleUpperCase(half.lang) : half.text) + (how.airy || 0) * String(half.text).length; });
    const lines = function (at) { return wide.reduce(function (sum, one) { return sum + (how.wraps ? Math.ceil(one * 1.05 * at / width) : 1); }, 0); };
    const side = Math.min(size, width / (wide.reduce(function (sum, one) { return sum + one; }, 0) + 0.95 * (wide.length - 1)));
    let under = how.wraps ? size : Math.min(size, width / Math.max.apply(null, wide));
    while (how.high && under > 1 && lines(under) * 1.2 * under > how.high) under *= 0.94;
    return side >= 0.72 * under ? 'side' : 'under';
  }
  // A clock on a board is the first language's own: 1:20PM, or 13:20.
  function ckClock(context, lang) {
    const minutes = timeToMinutes(context.clock && (context.clock.time24 || context.clock.time));
    if (minutes === null || !Strings) return String(context.clock && context.clock.time || '');
    return Strings.clockText(ckTwo(minutes), lang);
  }
  function ckTwo(minutes) { return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0'); }

  // ── COLOURS ─────────────────────────────────────────────────────────────
  function ckRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  function ckMix(hex, other, share) {
    const a = ckRgb(hex), b = ckRgb(other);
    if (!a || !b) return hex;
    return '#' + a.map(function (c, i) { return Math.round(c * (1 - share) + b[i] * share).toString(16).padStart(2, '0'); }).join('');
  }
  function ckLum(hex) { const c = ckRgb(hex) || [0, 0, 0]; return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; }
  // The legibility floor of the departures list (fids-core.js _fidsInk): a
  // colour under 3 to 1 on its ground gives way to near black or white. Some
  // airports have light rows on record, and white words are lost on them.
  function ckRel(hex) {
    const c = (ckRgb(hex) || [0, 0, 0]).map(function (v) { const x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  // how far apart two colours are, whatever their lightness (0 the same, 441 black and white)
  function ckFar(a, b) { const x = ckRgb(a), y = ckRgb(b); return x && y ? Math.sqrt(x.reduce(function (sum, c, i) { return sum + (c - y[i]) * (c - y[i]); }, 0)) : 441; }
  function ckContrast(a, b) { const x = ckRel(a), y = ckRel(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function ckInk(ink, ground) {
    if (ckRgb(ink) && ckContrast(ink, ground) >= 3) return ink;
    return ckRel(ground) > 0.45 ? '#111111' : '#FFFFFF';
  }
  // a ground white words stand on: dark enough, whatever the carrier
  function ckDeep(hex) {
    let deep = hex;
    for (let step = 0; step < 12 && ckLum(deep) > 48; step += 1) deep = ckMix(deep, '#000000', 0.16);
    return deep;
  }
  function ckCarrier(code) {
    const own = (ownValue(CK_COLOURS, code) || '#0033A1').split(' ');
    return { accent: own[0], dark: own[1] || '' };
  }
  // the card of the gate sign of an airline
  function ckGate(code) {
    const own = (ownValue(CK_GATE, code) || (ownValue(CK_COLOURS, code) ? '' : '. #FFFFFF #0033A1')).split(' ');
    const at = function (index, rule) { return own[index] && own[index] !== '.' ? own[index] : rule; };
    const accent = ckCarrier(code).accent;
    const plate = (ownValue(CK_PLATES, at(0, '')) || '').split(' ');
    const label = (ownValue(CK_LABELS, code) || '').split(' ');
    // a label in a light colour is drawn darker, so its white words are read
    const lane = ckLum(accent) > 170 ? ckMix(accent, '#141A14', 0.45) : accent;
    const art = at(3, 'F'), how = ownValue(CK_HOW, art.charAt(0)) || '', file = art.slice(1);
    const named = own[3] && own[3] !== '.';   // an emblem, else its tile
    const tiles = page && page.FIDS_SHARED_TILE || {};
    const shared = file ? (file.charAt(0) === '~' ? String(tiles.AC || '').replace(/[^/]*$/, '') + file.slice(1) : file) + (/\.[a-z]{3}(\?|$)/.test(file) ? '' : '.svg') : page && ownValue(named ? page.FIDS_SHARED_EMBLEM : tiles, code);
    return {
      plate: '/textures/' + (plate[0] || 'ac-lines-plate.jpg?v=22904'), base: plate[1] || ckMix(accent, '#0B0E14', 0.66), blend: plate[0] ? 'normal' : 'screen',
      ink: plate[2] && plate[2] !== '.' ? plate[2] : '#FFFFFF', good: plate[3] || '#34D399', warn: plate[4] || '#FBBF24', bad: plate[5] || '#F87171',
      disc: at(1, accent), discInk: at(2, '#FFFFFF'), how: wornBy(code).square ? 'is-full' : how, white: !wornBy(code).square && (how === 'is-ink' || how === 'is-full-ink'), art: wornBy(code).square || (how && typeof shared === 'string' ? shared : ''),
      label: label[0] || lane, labelEnd: label[1] || lane, labelInk: label[2] || '#FFFFFF', line: label[3] || at(4, lane)
    };
  }
  // THE LOOK BY DAY AND BY NIGHT (v24278): the schedule of the airport record
  // (dayNight, the settings page), read as the departures list reads it
  // (fids-core.js _fidsDayNightOf, _fidsDayNightPeriod): the local time of the
  // airport decides, across midnight too. A schedule that is off, or that the
  // boards cannot follow, an airport whose zone is not known, and a period set
  // to the airport's own look name none ('').
  const CK_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  function ckScheduledLook(record, context) {
    const plan = record.dayNight;
    const zone = context.airport && context.airport.timezone;
    if (!plan || typeof plan !== 'object' || plan.enabled !== true || !zone || !Strings) return '';
    const day = plan.day || '', night = plan.night || '', from = plan.dayStart, to = plan.nightStart;
    const looks = ['', 'custom'].concat(Object.keys(CK_LOOKS));
    if (looks.indexOf(day) === -1 || looks.indexOf(night) === -1 || !CK_TIME.test(String(from)) || !CK_TIME.test(String(to)) || from === to) return '';
    const now = Strings.time(new Date(Number.isFinite(context.nowMs) ? context.nowMs : Date.now()), langOf(context), zone, { clock24: true });
    if (!CK_TIME.test(now)) return '';
    return (from < to ? now >= from && now < to : now >= from || now < to) ? day : night;
  }
  // The rows of an airport as its departures list has them: the look of its
  // schedule for this time of day, else its own look: its palette, the board's
  // blue, or the light one; over it the row colours picked for the airport
  // (rowColours, v24280), unless the schedule names a look for now, else the
  // colours of its logo, where the airport chose them for its rows. A record
  // still on its way says nothing: the quiet dark rows stand until it is in.
  function ckRows(iata, context) {
    const record = airportRecord(iata);
    const own = record.customColors || {};
    if (!Object.keys(record).length && !ckKnown(iata)) return { odd: '#0B0236', even: '#00285C', back: '#0054A3', text: '#FFFFFF' };
    const scheduled = ckScheduledLook(record, context);
    const look = ckLook(scheduled || record.theme, own);
    const set = Colours && !scheduled ? Colours.set(record.rowColours) : null;
    if (set) return Object.assign(look, { odd: set.odd, even: set.even, head: set.head, set: Colours.painted(set) });
    const palette = record.rowPalette === 'airport' ? ckPalette(iata) : null;
    const plan = palette && Colours.rows(palette);
    if (!plan) return look;
    // a logo whose colours read as a status gives the column titles alone
    return Object.assign(look, { head: plan.head }, plan.rows ? { odd: plan.odd, even: plan.even, text: '#FFFFFF', own: true } : {});
  }
  // The rows its flight list has from the colours picked for them, or from the
  // logo, for the small drawing of its usual look in the Studio: null where
  // they are those of its theme.
  function logoRows(iata) {
    const set = Colours ? Colours.set(airportRecord(iata).rowColours) : null;
    if (set) return { rowOdd: set.odd, rowEven: set.even, text: Colours.painted(set).on[0].words };
    const palette = airportRecord(iata).rowPalette === 'airport' ? ckPalette(iata) : null;
    const plan = palette && Colours.rows(palette);
    return plan && plan.rows ? { rowOdd: plan.odd.toLowerCase(), rowEven: plan.even.toLowerCase(), text: '#ffffff' } : null;
  }
  function ckLook(theme, own) {
    if (theme === 'custom') return { odd: own.rowOdd || own.bg || '#0C1E3A', even: own.rowEven || own.bg || '#122943', back: own.bg || '#0A1628', text: own.text || '#FFFFFF' };
    const look = ownValue(CK_LOOKS, theme) || CK_LOOKS['tus-teal'];
    const at = look.split(' ');
    return { odd: at[0], even: at[1], back: at[2], text: at[3] };
  }
  // the codes of the cities: one ink both rows can carry, else the best of each
  function ckCodeInks(odd, even) {
    const reads = function (ink, ground) { return ckContrast(ink, ground) >= 4.5; };
    const inks = ['#B8D3FF', '#00235C', '#000814'];
    const both = inks.find(function (ink) { return reads(ink, odd) && reads(ink, even); });
    return [odd, even].map(function (ground) { return both || inks.find(function (ink) { return reads(ink, ground); }) || '#FFFFFF'; });
  }
  // What the parts of one screen are painted in: the airline's on a screen of
  // one airline (the gate sign), the airport's rows with none (the list).
  function ckPaint(context) {
    const paint = ckPainted(context);
    const own = ckChosen(context).paint;
    return own ? ckOwnPaint(paint, own) : paint;
  }
  // MY OWN COLOURS (v24287): the rows and the words on them, and the band of
  // the header, in the colours staff chose; never unreadable: words under 4.5
  // to 1 on either row are drawn in black or in white, whichever reads best.
  // The status colours of the rows are those of the list, whatever is chosen.
  // (pure black: on any ground black or white reads at 4.58 to 1 at least; a
  // softer black leaves mid-tone grounds under 4.5)
  function ckReads(ground) { return ckContrast('#000000', ground) >= ckContrast('#FFFFFF', ground) ? '#000000' : '#FFFFFF'; }
  function ckWordsOn(words, odd, even) {
    const both = function (ink) { return ckContrast(ink, odd) >= 4.5 && ckContrast(ink, even) >= 4.5; };
    if (both(words)) return [words, words];
    // one ink for both rows where it reads on both; else each row the one that reads on it
    const one = [ckReads(odd), ckReads(even)].find(both);
    return one ? [one, one] : [ckReads(odd), ckReads(even)];
  }
  function ckOwnPaint(paint, own) {
    const odd = own.rows, even = ckMix(own.rows, ckRel(own.rows) > 0.45 ? '#000000' : '#FFFFFF', 0.09);
    const inks = ckWordsOn(own.words, odd, even);
    const codes = ckCodeInks(odd, even);
    return Object.assign({}, paint, {
      odd: odd, even: even, back: ckMix(odd, '#000000', 0.35), oddInk: inks[0], evenInk: inks[1], oddCode: codes[0], evenCode: codes[1],
      // the gate number and the edge of picked row colours are of those colours: in the words here
      gates: paint.gates ? [inks[0], inks[1]] : paint.gates, edge: '',
      band: own.band, bandTop: own.band, bandInk: ckReads(own.band), own: true
    });
  }
  // For the Studio (v24287): the colours a check-in screen is painted in now,
  // for "My own" to start from, and whether the words chosen are read on the
  // rows chosen (else a TV shows them in black or in white).
  function checkinColours(documentModel, context) {
    const modules = effectiveModules(documentModel, context.scene || 'default');
    const plain = Object.assign({}, ckLookOf(documentModel.canvas), { paint: null });
    const shared = checkinContext(modules.filter(function (module) { return module.enabled !== false; }), Object.assign({}, context, { ckLook: plain }), ckHiddenInUsual(documentModel, modules));
    const p = ckPaint(shared);
    const hex = function (value, usual) { return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toLowerCase() : usual; };
    // with no airline the header is the band of the list (airlineBrandContent):
    // its own colour, where the words stand on it, not the white of a gate sign
    const airline = shared.checkin.airline;
    const iata = String(context.airport && context.airport.iata || '').toUpperCase();
    const band = airline && airline.name ? hex(p.band, '#ffffff') : hex(ckBandStops(iata, '')[0], CK_BANDS.plain.split(' ')[0]);
    return { band: band, rows: hex(p.odd, '#0c1e3a'), words: hex(p.oddInk, '#ffffff') };
  }
  function checkinWordsRead(paint) {
    const own = ckOwnPaint({}, paint);
    return String(own.oddInk).toLowerCase() === String(paint.words).toLowerCase() && String(own.evenInk).toLowerCase() === String(paint.words).toLowerCase();
  }
  function ckPainted(context) {
    const airline = context.checkin ? context.checkin.airline : null;
    const iata = String(context.airport && context.airport.iata || '').toUpperCase();
    if (airline && (airline.name || airline.code)) {
      const code = airline.mark || airline.code;
      const own = ckCarrier(code);
      // the bar with the date and the words of the band: the dark of the
      // carrier, or the near black of the gate where it has none
      const dark = own.dark || '#0C1119';
      const deep = ckDeep(own.dark || (ckLum(own.accent) < 120 ? own.accent : dark));
      const black = ckLum(deep) < 14;
      const tint = own.dark || own.accent;
      const odd = black ? '#17181B' : ckMix(deep, '#000000', 0.12), even = black ? '#24262B' : ckMix(deep, '#FFFFFF', 0.09);
      const ground = black ? '#040404' : ckMix(deep, '#000000', 0.55);
      return Object.assign(ckGate(code), {
        accent: own.accent, accentInk: ckLum(own.accent) > 170 ? '#0F172A' : '#FFFFFF', dark: dark,
        // Moncton's band is its own cream, every other airport's the carrier at
        // 12% on white (fids-core.js _silkTint)
        bandTop: iata === 'YQM' ? '#F7F4EC' : ckMix('#FFFFFF', tint, 0.05), band: iata === 'YQM' ? '#F5F1E7' : ckMix('#FFFFFF', tint, 0.12),
        odd: odd, even: even, back: ground, oddInk: '#FFFFFF', evenInk: '#FFFFFF', oddCode: black ? '#C9CED6' : '#B8D3FF', evenCode: black ? '#C9CED6' : '#B8D3FF',
        ground: ground
      });
    }
    const rows = ckRows(iata, context);
    const set = rows.set;
    const codes = set ? [set.on[0].code, set.on[1].code] : ckCodeInks(rows.odd, rows.even);
    const inks = set ? [set.on[0].words, set.on[1].words] : [ckInk(rows.text, rows.odd), ckInk(rows.text, rows.even)];
    // the cards beside them: in the colours of the logo too, where the rows are
    // (picked colours may be light: the first of the set white words stand on)
    const white = function (c) { return ckContrast('#FFFFFF', c) >= 4.5; };
    const accent = rows.own ? rows.head : set && [set.head, set.odd, set.even].concat(codes).find(white) || '#1D4C86';
    const dark = rows.own ? rows.odd : set ? [set.odd, set.even].find(white) || ckMix(accent, '#000000', 0.5) : '#071B3C';
    return { cols: rows.head || '', flat: set && set.titles, edge: set && set.edge, gates: set && [set.on[0].gate, set.on[1].gate], accent: accent, accentInk: '#FFFFFF', dark: dark, bandTop: '#FFFFFF', band: '#FFFFFF',
      odd: rows.odd, even: rows.even, back: rows.back, oddInk: inks[0], evenInk: inks[1], oddCode: codes[0], evenCode: codes[1],
      ground: ckMix(dark, '#000000', 0.45),
      plate: '/textures/ac-lines-plate.jpg?v=22904', base: ckMix(accent, '#0B0E14', 0.66), blend: 'screen', ink: '#FFFFFF', good: '#34D399', warn: '#FBBF24', bad: '#F87171',
      disc: accent, discInk: '#FFFFFF', how: '', art: '', label: accent, labelEnd: accent, labelInk: '#FFFFFF', line: '#9FC4E8' };
  }
  // the typeface: the one staff chose for the screen (v24287), else the airport's
  // (v24328: of one part, where staff chose one for it)
  function ckFontKey(context) {
    if (context.partFont) return context.partFont;
    const own = ckChosen(context).font;
    if (own && Object.prototype.hasOwnProperty.call(CK_FONTS, own)) return own;
    return String(airportRecord(context.airport && context.airport.iata).font || '');
  }
  function ckFont(context) {
    const pick = ckFontKey(context);
    if (pick === Schema.OLDER_LETTERS) return 'inherit';
    const stack = Object.prototype.hasOwnProperty.call(CK_FONTS, pick) ? CK_FONTS[pick] : CK_FONTS['orion-nord'];
    return Strings && Strings.withScripts ? Strings.withScripts(stack) : stack;
  }
  // SQUARE CORNERS (v24287): every rounded corner of the screen is drawn as
  // calc(... * var(--ck-round,1)) in css/studio-modules.css; a square screen
  // sets it to 0. A round one writes nothing, as before.
  function ckSquare(context) { return ckChosen(context).corners === 'square' ? '--ck-round:0;' : ''; }
  // what every part of the screen carries: its typeface and its paint
  function ckVars(context) {
    const p = ckPaint(context);
    return 'font-family:' + escapeHTML(ckFont(context)) + ';' + ckSquare(context) + '--ck-accent:' + p.accent + ';--ck-accent-ink:' + p.accentInk + ';--ck-dark:' + p.dark + ';--ck-band-top:' + p.bandTop + ';--ck-band:' + p.band +
      ';--ck-odd:' + p.odd + ';--ck-even:' + p.even + ';--ck-odd-ink:' + p.oddInk + ';--ck-even-ink:' + p.evenInk + ';--ck-odd-code:' + p.oddCode + ';--ck-even-code:' + p.evenCode + ';--ck-back:' + p.back +
      // the column titles in the colour of the logo, under the gloss of the bar
      // (picked row colours have them flat, in an ink of their own, and may
      // have a colour for the gate number and the bar at the edge of a row)
      (p.flat ? ';--ck-cols:' + p.cols + ';--ck-cols-ink:' + p.flat + ';--ck-cols-line:' + p.cols + ';--ck-odd-gate:' + p.gates[0] + ';--ck-even-gate:' + p.gates[1] + (p.edge ? ';--ck-edge:' + p.edge : '') :
        p.cols ? ';--ck-cols:linear-gradient(180deg,rgba(255,255,255,.14) 0%,rgba(255,255,255,0) 45%,rgba(0,0,0,.16) 100%),' + p.cols : '') +
      ';--ck-plate:url(' + p.plate + ');--ck-base:' + p.base + ';--ck-blend:' + p.blend + ';--ck-ink:' + p.ink + ';--ck-ink-shade:' + (ckLum(p.ink) < 120 ? '0 .02em 0 rgba(255,255,255,.55)' : '0 .03em .05em rgba(0,0,0,.6)') +
      ';--ck-good:' + p.good + ';--ck-warn:' + p.warn + ';--ck-bad:' + p.bad + ';--ck-disc:' + p.disc + ';--ck-disc-ink:' + p.discInk + ';--ck-label:' + p.label + ';--ck-label-end:' + p.labelEnd + ';--ck-label-ink:' + p.labelInk + ';--ck-label-line:' + p.line + ';';
  }

  // The country of the airport, as far as a design says it.
  function ckCountry(airport) {
    const iata = String(airport.iata || '').toUpperCase();
    return String(airport.country || '').toUpperCase() || (/^Y[A-Z]{2}$/.test(iata) ? 'CA' : Strings && Strings.tempUnit && Strings.tempUnit('', airport.timezone) === 'F' ? 'US' : '');
  }
  // The winter snow, 1 to 30 December at the airport, where Christmas Day is a
  // holiday (fids-core.js _fidsHolidayFor).
  function ckSnow(context) {
    const airport = context.airport || {}, country = ckCountry(airport), iata = String(airport.iata || '').toUpperCase();
    const among = function (list, code) { return list.split(' ').indexOf(code) !== -1; };
    if (/^[A-Z]{2}$/.test(country) ? among(CK_NO_CHRISTMAS, country) : !among(CK_SNOW_ONLY, iata) && (!among(CK_NEW_YEAR_AT, iata) || among(CK_YEAR_ONLY, iata))) return false;
    const day = ckDay(context);
    return day.month === 12 && day.day <= 30;
  }
  // The flag of Acadia on the band of Moncton, 1 to 15 August (fids-core.js
  // ACADIAN_SEASON).
  function ckAcadian(context) {
    if (String(context.airport && context.airport.iata || '').toUpperCase() !== 'YQM') return false;
    const day = ckDay(context);
    return day.month === 8 && day.day <= 15;
  }
  // the day and the month at the airport
  function ckDay(context) {
    try {
      const now = new Date(Number.isFinite(context.nowMs) ? context.nowMs : Date.now());
      const part = function (only) { return parseInt(Strings.date(now, langOf(context), only, (context.airport || {}).timezone || undefined), 10); };
      return { month: part({ month: 'numeric' }), day: part({ day: 'numeric' }) };
    } catch (error) { return {}; }
  }

  // ── NEW YEAR: THE BALL DROP (v24278) ────────────────────────────────────
  // The look of the boards for 31 December and 1 January (fids-core.js, "NEW
  // YEAR: THE BALL DROP"): their days, their countries, the clock of the
  // airport, their licensed pictures, and no words.
  //   eve    31 December: the year that ends, the gold ball at the top of its
  //          mast, the time left to midnight beside an hourglass. The ball
  //          slides down over the last minute; for the last ten seconds the
  //          seconds stand alone.
  //   first  the first minute: the year that begins (the digits that changed
  //          turn over), the ball lit at the foot, the bursts.
  //   new    the rest of 1 January: the year and the bursts, a large one where
  //          the ball stood.
  // Nothing moves but in those two minutes. A picture of the clock at 10:10
  // (BoardStrings.demoClock: the Studio) holds its countdown still, as there.
  function ckNewYear(context) {
    const airport = context.airport || {};
    const country = ckCountry(airport);
    if (country ? CK_NO_NEW_YEAR.split(' ').indexOf(country) !== -1 : CK_NEW_YEAR_AT.split(' ').indexOf(String(airport.iata || '').toUpperCase()) === -1) return null;
    if (!Strings) return null;
    try {
      const zone = airport.timezone || undefined;
      let now = new Date(Number.isFinite(context.nowMs) ? context.nowMs : Date.now());
      if (Strings.demoClock && Strings.demoClock()) now = new Date(Math.floor(Strings.clockNow(now, zone).getTime() / 60000) * 60000);
      const part = function (name) { const only = {}; only[name] = 'numeric'; return parseInt(Strings.date(now, langOf(context), only, zone), 10); };
      const month = part('month'), day = part('day');
      if (!(month === 12 && day === 31) && !(month === 1 && day === 1)) return null;
      const clock = Strings.time(now, langOf(context), zone, { clock24: true, seconds: true }).split(':').map(Number);
      const gone = clock[0] * 3600 + clock[1] * 60 + clock[2] + (now.getTime() % 1000) / 1000;
      const year = part('year');
      if (!Number.isFinite(gone) || !Number.isFinite(year)) return null;
      const eve = month === 12;
      return { key: (eve ? 'eve' : gone < 60 ? 'first' : 'new') + ':' + year, eve: eve, year: year, gone: gone, left: 86400 - gone };
    } catch (error) { return null; }
  }
  // the countdown (fids-core.js _nyTimer): H:MM:SS, the seconds alone at the end
  function ckLeft(left) {
    const s = Math.min(86399, Math.max(0, Math.ceil(left - 1e-6)));
    if (s <= 10) return { big: true, text: String(s) };
    const two = function (n) { return String(n).padStart(2, '0'); };
    return { big: false, text: Math.floor(s / 3600) + ':' + two(Math.floor(s % 3600 / 60)) + ':' + two(s % 60) };
  }
  // how far down its mast the ball is: 0 at the top, 1 at the foot
  function ckDrop(left) { return left > 60 ? 0 : Math.min(1, 1 - left / 60); }
  function ckYearArt(name, cls) { return '<img class="' + cls + '" src="' + CK_NEW_YEAR_ART + name + '.webp?v=24224" alt="">'; }
  // The pieces, in one block: the mast, and beside it the countdown (then the
  // bursts) over the year, which keeps its place at midnight. They take the size
  // their place has, and are left out of one too small (css/studio-modules.css).
  function ckYearContent(state, place) {
    const turning = !state.eve && state.gone < 1.5, opening = !state.eve && state.gone >= 60 && state.gone < 61.5;
    const was = String(state.year - 1);
    const digits = String(state.year).split('').map(function (digit, index) { return ckYearArt('digit-' + digit, 'ck-ny-digit' + (digit === was.charAt(index) ? '' : ' is-turned')); }).join('');
    const timer = state.eve ? ckLeft(state.left) : null;
    const kind = state.key.split(':')[0];
    const pole = kind === 'new' ? ckYearArt('burst', 'ck-ny-burst') : '<i class="ck-ny-mast"></i><span class="ck-ny-ball" style="--ck-drop:' + (state.eve ? ckDrop(state.left) : 1).toFixed(4) + '">' + ckYearArt('ball', 'ck-ny-gold') + '</span>';
    const over = timer ? '<span class="ck-ny-cap' + (timer.big ? ' is-big' : '') + '"><i class="ck-ny-glass"></i><b class="ck-ny-num">' + timer.text + '</b></span>' : ckYearArt('burst', 'ck-ny-burst') + ckYearArt('burst', 'ck-ny-burst');
    return '<div class="ck-ny is-' + kind + (turning ? ' is-turning' : '') + (opening ? ' is-opening' : '') + '" data-ck-ny="' + state.key + '" aria-hidden="true"' + (place ? ' style="' + place + '"' : '') + '><div class="ck-ny-in">' +
      '<span class="ck-ny-pole">' + pole + '</span><span class="ck-ny-main"><span class="ck-ny-top">' + over + '</span><span class="ck-ny-year">' + digits + '</span></span></div></div>';
  }
  // Once a second on a TV (studio-player.js): the countdown and the ball are set
  // in the picture that is there. true when the picture itself is another one:
  // midnight, the minute of the ball over, the day over.
  function newYearTick(root, context) {
    const block = root && typeof root.querySelector === 'function' ? root.querySelector('.ck-ny') : null;
    if (!block) return false;
    const state = ckNewYear(context);
    if (!state || block.getAttribute('data-ck-ny') !== state.key) return true;
    if (!state.eve) return false;
    const timer = ckLeft(state.left), cap = block.querySelector('.ck-ny-cap'), number = block.querySelector('.ck-ny-num'), ball = block.querySelector('.ck-ny-ball');
    if (number && number.textContent !== timer.text) number.textContent = timer.text;
    if (cap) cap.classList.toggle('is-big', timer.big);
    if (ball) ball.style.setProperty('--ck-drop', ckDrop(state.left).toFixed(4));
    return false;
  }

  // ── SIZES ───────────────────────────────────────────────────────────────
  // Everything is as large as its place allows, worked out before it is drawn
  // from how wide the words are in the boards' typefaces; fitText then holds
  // what is still too long, as everywhere.
  // how wide its letters run beside those of Bricolage Grotesque (v24298:
  // no pick is now Orion Nord, 1.06 for names and numbers; AC Heritage 1.25)
  function ckFaceWidth(context) {
    const pick = ckFontKey(context);
    return pick === '' || pick === 'orion-nord' ? 1.06 : pick === 'ac-heritage' ? 1.25 : pick.indexOf('ac-nord') === 0 ? 1.08 : pick.indexOf('cabinet') === 0 ? 1.05 : pick === 'bricolage-semicond' || pick === 'bricolage-cond' ? 0.87 : 1;
  }
  let ckFace = 1;   // of the part being drawn (ckBox)
  function ckEms(text) {
    let ems = 0;
    for (const letter of String(text == null ? '' : text)) {
      const c = letter.codePointAt(0);
      if (c >= 0x2e80) ems += 1.02 / ckFace;
      else if (c >= 0x600 && c < 0x780) ems += 0.56 / ckFace;
      else if (/[\s.,:;|·'’!ijlIıíìîï1]/.test(letter)) ems += 0.27;
      else if (/[ftr()J-]/.test(letter)) ems += 0.39;
      else if (letter === '–') ems += 0.52;
      else if (/[mwMW—%]/.test(letter)) ems += 0.87;
      else if (/[A-ZÀ-Þ]/.test(letter)) ems += 0.63;
      else ems += 0.575;
    }
    return ems * 1.02 * ckFace;
  }
  function ckLongest(halves) { return Math.max.apply(null, [0].concat(halves.map(function (half) { return ckEms(half.text); }))); }
  function ckTogether(halves) { return halves.reduce(function (sum, half) { return sum + ckEms(half.text); }, 0) + Math.max(0, halves.length - 1) * 0.95; }
  function ckBox(module, context, w, h) {
    const canvas = context.canvas || {};
    const layout = module.layout || {};
    ckFace = ckFaceWidth(context);
    return { w: (Number(layout.w) || w) / 100 * (Number(canvas.width) || 1920), h: (Number(layout.h) || h) / 100 * (Number(canvas.height) || 1080) };
  }
  function ckEm(px) { return (px / 10).toFixed(3) + 'em'; }

  // ── WHAT IS DRAWN, AND WHERE ────────────────────────────────────────────
  const CK_PARTS = ['flight-assignment', 'counter-status', 'queue-guidance', 'passenger-message'];
  // a part as a new design has it: its place, and what the editor asks in it;
  // in another arrangement of the screen (v24287), its place there
  function ckMade(type, arrange) {
    const made = Schema.MODULE_REGISTRY.checkin.find(function (item) { return item.type === type; }) || {};
    const spot = arrange && arrange !== 'flights-top' && Schema.checkinSpot ? Schema.checkinSpot(arrange, type) : null;
    return spot ? Object.assign({}, made, { layout: spot }) : made;
  }
  // ── WHAT STAFF CHOSE FOR THE WHOLE SCREEN (v24287) ───────────────────────
  // Its corners, the place of its parts, its letters and its own colours
  // (studio-schema.js checkinLook). A design that chose none is drawn as it
  // was: nothing of these is written into its picture.
  const CK_PLAIN = Object.freeze({ corners: 'round', arrange: 'flights-top', font: '', paint: null });
  function ckLookOf(canvas) { return Schema && Schema.checkinLook ? Schema.checkinLook(canvas) : CK_PLAIN; }
  function ckChosen(context) { return context && context.ckLook || CK_PLAIN; }
  // the pieces of the Next flights that are shown (studio-schema.js CHECKIN_COLUMNS)
  function ckColumns(props) {
    return Schema && Schema.checkinColumns ? Schema.checkinColumns(props) : { time: true, destination: true, gate: true, status: true, heads: true };
  }
  // a part a TV has nothing to show in: no counters chosen, no words typed
  function ckEmpty(module) {
    const props = module.props || {};
    if (module.type === 'counter-status') return !countersChosen(props);
    if (module.type !== 'queue-guidance') return false;
    return !(typeof props.body === 'string' ? props.body.trim() : props.body && Object.keys(props.body).some(function (code) { return props.body[code]; }));
  }
  // NO EMPTY BAND: the place of a part with nothing in it, or that staff hid
  // or deleted, goes to the flights and the counters of its column. Nothing else moves:
  // a place somebody put another part over is that part's, parts that stand
  // over one another are left alone, and the editor shows every part where it
  // is kept, so it can be picked and moved.
  // v24287 — a header staff hid gives its place too, across the top (one they
  // deleted keeps it, as it did); in the arrangement "Side by side" the flights
  // and the counters beside each other grow as one row.
  function ckPlaces(modules, context) {
    const shown = modules.filter(function (module) { return module.enabled !== false; });
    if (context.editing) return shown;
    const look = ckChosen(context), side = look.arrange === 'side';
    const all = shown.filter(function (module) { return !ckEmpty(module); });
    const box = function (module) { const l = module.layout || {}; return { x: Number(l.x) || 0, y: Number(l.y) || 0, r: (Number(l.x) || 0) + (Number(l.w) || 0), b: (Number(l.y) || 0) + (Number(l.h) || 0) }; };
    const meet = function (a, b) { return a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.2 && b.y < a.b - 0.2; };
    const head = function (module) { return module.type === 'airline-brand'; };
    // v24331 - the card of a message that was taken apart stands for the message:
    // it is a row as that was, and what stands on the card goes along with it
    const cards = all.filter(function (module) { return isDeskCard(module, context); }), cardOf = {};
    const drawn = !cards.length ? all : all.filter(function (module) {
      const at = box(module), x = (at.x + at.r) / 2, y = (at.y + at.b) / 2;
      if (CK_PARTS.indexOf(module.type) !== -1 || head(module) || cards.indexOf(module) !== -1) return true;
      cardOf[module.id] = cards.find(function (card) { const its = box(card); return x > its.x && x < its.r && y > its.y && y < its.b; });
      return !cardOf[module.id];
    });
    const parts = modules.filter(function (module) { return CK_PARTS.indexOf(module.type) !== -1 || head(module) && module.enabled === false; });
    // a part staff deleted gives its place as one they hid does
    CK_PARTS.forEach(function (type) {
      const made = ckMade(type, look.arrange);
      if (made.layout && !parts.some(function (module) { return module.type === type; })) parts.push({ id: '', type: type, layout: made.layout });
    });
    // a row staff added (studio.js checkinRoom: a clock, a picture) is a row of
    // the column too: it moves along, and what stands over a part does not
    const top = Math.min.apply(null, parts.map(function (module) { return box(module).y; }));
    const foot = Math.max.apply(null, parts.map(function (module) { return box(module).b; }));
    // (and the place it has is no empty one of a message)
    parts.slice().forEach(function (part) { if (drawn.indexOf(part) === -1 && cards.some(function (card) { return meet(box(part), box(card)); })) parts.splice(parts.indexOf(part), 1); });
    drawn.filter(function (module) {
      const at = box(module);
      return CK_PARTS.indexOf(module.type) === -1 && at.y >= top - 0.2 && at.b <= foot + 0.2 && !parts.some(function (part) { return meet(box(part), at); });
    }).forEach(function (module) { parts.push(module); });
    const free = parts.filter(function (module) {
      return drawn.indexOf(module) === -1 && !drawn.some(function (other) { return meet(box(module), box(other)); });
    });
    if (!free.length) return all;
    // (v24330: the signs of the counters, where one was split, are one thing when
    // together they fill one place: things of a list, each { parts, x, y, r, b })
    const round = function (list) { const boxes = list.map(box); return { parts: list, x: Math.min.apply(null, boxes.map(function (at) { return at.x; })), y: Math.min.apply(null, boxes.map(function (at) { return at.y; })), r: Math.max.apply(null, boxes.map(function (at) { return at.r; })), b: Math.max.apply(null, boxes.map(function (at) { return at.b; })) }; };
    const things = function (list) {
      const signs = list.filter(function (module) { return module.type === 'counter-status'; }), all = signs.length > 1 && round(signs);
      const one = all && signs.reduce(function (sum, module) { const at = box(module); return sum + (at.r - at.x) * (at.b - at.y); }, 0) > 0.85 * (all.r - all.x) * (all.b - all.y) && !signs.some(function (module, index) { return signs.slice(index + 1).some(function (other) { return meet(box(module), box(other)); }); });
      return list.filter(function (module) { return !one || signs.indexOf(module) === -1; }).map(function (module) { return round([module]); }).concat(one ? [all] : []);
    };
    // the rows of the column: parts beside each other are one row
    const rows = [];
    parts.filter(function (module) { return drawn.indexOf(module) !== -1 || free.indexOf(module) !== -1; })
      .sort(function (a, b) { return box(a).y - box(b).y; })
      .forEach(function (module) {
        const at = box(module);
        const last = rows[rows.length - 1];
        if (last && at.y < last.b - 0.2) { last.parts.push(module); last.b = Math.max(last.b, at.b); last.x = Math.min(last.x, at.x); last.r = Math.max(last.r, at.r); }
        else rows.push({ y: at.y, b: at.b, x: at.x, r: at.r, parts: [module] });
      });
    rows.forEach(function (row) {
      row.things = things(row.parts);
      // (with one sign at most, as it was: one that ends before the next is even too)
      let foot = -1;
      row.even = row.parts.filter(function (module) { return module.type === 'counter-status'; }).length > 1
        ? row.things.every(function (thing) { return Math.abs(thing.y - row.y) < 0.3 && Math.abs(thing.b - row.b) < 0.3; })
        : row.parts.every(function (module) { const at = box(module); foot = Math.max(foot, at.b); return Math.abs(at.y - row.y) < 0.3 && foot - at.b < 0.3; });
    });
    const others = drawn.filter(function (module) { return parts.indexOf(module) === -1; });
    const placed = {};
    const now = function (module) { const at = box(module), its = placed[module.id] || {}, x = its.x === undefined ? at.x : its.x, y = its.y === undefined ? at.y : its.y; return { x: x, y: y, r: x + (its.w === undefined ? at.r - at.x : its.w), b: y + (its.h === undefined ? at.b - at.y : its.h) }; };
    // what stood in one place, in another
    const fill = function (list, from, to) { list.forEach(function (module) { const at = now(module), w = (to.r - to.x) / (from.r - from.x), h = (to.b - to.y) / (from.b - from.y); placed[module.id] = { x: to.x + (at.x - from.x) * w, w: (at.r - at.x) * w, y: to.y + (at.y - from.y) * h, h: (at.b - at.y) * h }; }); };
    const open = rows.map(function (row) {
      const here = function (list) { return list.filter(function (module) { return drawn.indexOf(module) !== -1; }); }, left = row.things.filter(function (thing) { return here(thing.parts).length; });
      // one of two beside each other: it takes the width of both; and the signs
      // that are left of a place they filled together, that place
      if (row.even) left.forEach(function (thing) {
        const its = here(thing.parts), to = left.length === 1 && row.things.length > 1 ? { x: row.x, r: row.r, y: thing.y, b: thing.b } : thing;
        if (its.length < thing.parts.length || to !== thing) fill(its, round(its), to);
      });
      return here(row.parts);
    });
    const growers = [];
    const grows = function (module) { return module.type === 'flight-assignment' || module.type === 'counter-status'; };
    open.forEach(function (here, index) {
      const left = rows[index].things.filter(function (thing) { return thing.parts.some(function (module) { return here.indexOf(module) !== -1; }); }).length;
      // (v24330: and the signs of counters that fill one place, as the one they were)
      if (left === 1 && here.every(grows)) growers.push(index);
      else if (left > 1 && rows[index].even && here.every(side ? grows : function (module) { return module.type === 'counter-status'; })) growers.push(index);
    });
    const column = rows.length ? { x: Math.min.apply(null, rows.map(function (row) { return row.x; })), y: rows[0].y, r: Math.max.apply(null, rows.map(function (row) { return row.r; })), b: rows[rows.length - 1].b } : null;
    const clear = !!column && !others.some(function (module) { return meet(column, box(module)); });
    const wide = rows.every(function (row, index) { return !open[index].length || row.r - row.x >= 85; });
    if (growers.length && clear && wide && open.some(function (here) { return !here.length; })) {
      const gap = 2;
      const kept = rows.filter(function (row, index) { return open[index].length; });
      // the place of a hidden header reaches the edge: what grows into it keeps clear of it
      const edge = function (index) { return !open[index].length && rows[index].parts.every(head); };
      const from = edge(0) ? Math.max(rows[0].y, 2) : rows[0].y, to = edge(rows.length - 1) ? Math.min(rows[rows.length - 1].b, 98) : rows[rows.length - 1].b;
      const room = to - from - gap * (kept.length - 1);
      const still = kept.reduce(function (sum, row) { return sum + (growers.some(function (index) { return rows[index] === row; }) ? 0 : row.b - row.y); }, 0);
      const grown = growers.reduce(function (sum, index) { return sum + rows[index].b - rows[index].y; }, 0);
      let y = from;
      rows.forEach(function (row, index) {
        if (!open[index].length) return;
        const was = row.b - row.y;
        const h = growers.indexOf(index) === -1 ? was : was * (room - still) / grown;
        open[index].forEach(function (module) { const at = now(module); placed[module.id] = Object.assign(placed[module.id] || {}, { y: y + (at.y - row.y) * h / was, h: (at.b - at.y) * h / was }); });
        y += h + gap;
      });
    }
    return all.map(function (module) {
      const card = cardOf[module.id];
      if (card && placed[card.id]) fill([module], box(card), now(card));
      return placed[module.id] ? Object.assign({}, module, { layout: Object.assign({}, module.layout, placed[module.id]) }) : module;
    });
  }

  // v24330 - THE COUNTERS OF A SCREEN, those of every counter sign on it: 1 to 4
  // and 5 to 8 beside each other are 1 to 8 (said), and with a gap between them
  // both are said. null: no sign has any.
  function countersOf(modules) {
    const runs = [];
    modules.filter(function (module) { return module.type === 'counter-status' && countersChosen(module.props); }).map(function (module) { return counterRange(module.props); })
      .sort(function (a, b) { return a.from - b.from || a.to - b.to; }).forEach(function (range) {
        const last = runs[runs.length - 1];
        if (last && range.from <= last.to + 1) last.to = Math.max(last.to, range.to); else runs.push({ from: range.from, to: range.to });
      });
    if (!runs.length) return null;
    return { from: runs[0].from, to: runs[runs.length - 1].to, said: runs.map(function (run) { return run.from === run.to ? String(run.from) : run.from + '–' + run.to; }).join(', ') };
  }
  // the words for them: what staff typed, else the numbers, where there are two
  // in Arabic the numbers read 5 to 8 from the left too, as the signs stand
  function ckCountersSaid(props, context) {
    const said = props.counters ? ckTyped(props.counters, context) : [], range = context.checkin && context.checkin.counters;
    if (said.length || !range || range.to <= range.from) return said;
    return ckWord('countersRange', context, { RANGE: range.said }).map(function (half) {
      return half.lang === 'ar' ? Object.assign(half, { html: half.html.replace(range.said, '<bdi dir="ltr">' + range.said + '</bdi>') }) : half;
    });
  }

  // What the parts of a check-in screen share: the airline picked on its
  // header, the counters under it, and the departures of that airline, which
  // are also the ones its {flight...} words tell of.
  // (hidden: the parts staff hid in the usual look; a header hidden there
  // still says whose screen it is. One hidden in another look only leaves
  // that look without an airline, as it did before v24287.)
  function checkinContext(modules, context, hidden) {
    // (v24330: the piece that shows the airline says it too, on a screen with no header)
    const says = function (module) { return module.type === 'airline-brand' || module.type === 'head-piece' && Schema.headShows(module.props) === 'airline'; };
    const named = function (module) { return says(module) && module.props && module.props.airline; };
    // (one that is hidden says it only where none is shown, and never a piece:
    // that one may be there for another look alone)
    const brand = modules.find(named) || (modules.some(says) ? null : (hidden || []).find(function (module) { return module.enabled === false && module.type === 'airline-brand' && named(module); }));
    const airline = airlineOf(brand && brand.props.airline);
    const rows = context.rows || {};
    // (as on its TV, studio-data.js tvRows: a flight that has left is off it)
    const departures = (rows.departures || []).filter(function (row) { return row[4] !== 'Departed'; });
    if (airline) airline.mark = ckMark(airline);
    // (v24330: a header is taken apart before anybody chose the counters of the
    // sign under it: their numbers get a place too)
    const signs = context.forPieces && !countersOf(modules) && modules.some(function (module) { return module.type === 'counter-status'; });
    return Object.assign({}, context, {
      languages: Array.isArray(context.languages) && context.languages.length ? context.languages : airportPair(context),
      checkin: { airline: airline, counters: signs ? { from: 1, to: 4, said: '1–4' } : countersOf(modules), departures: departures },
      rows: Object.assign({}, rows, { departures: rowsOfAirline(departures, airline) })
    });
  }
  // the parts of a look (effective) that are hidden in the usual look too
  function ckHiddenInUsual(documentModel, modules) {
    const usual = {};
    (documentModel.modules || []).forEach(function (module) { usual[module.id] = module.enabled !== false; });
    return modules.filter(function (module) { return module.enabled === false && usual[module.id] === false; });
  }
  // the code whose art an airline has: its own, or of the name an older design
  // holds, when that is the name of an airline of the boards
  function ckMark(airline) {
    if (!airline) return '';
    if (airline.code) return airline.name ? airline.code : '';
    const names = page && page.FIDS_SHARED_AIRLINE || {};
    const wanted = airline.name.toLowerCase();
    return Object.keys(names).find(function (code) { return /^[A-Z0-9]{2}$/.test(code) && String(names[code]).trim().toLowerCase() === wanted; }) || '';
  }
  function ckGround(context) {
    const canvas = context.canvas || {};
    if (/^#[0-9a-fA-F]{3,8}$/.test(String(canvas.background || '')) || safePicture(canvas.backgroundImage)) return '';
    return '<div class="ck-ground" aria-hidden="true" style="background-color:' + ckPaint(context).ground + '"></div>';
  }

  // ── THE BAND ────────────────────────────────────────────────────────────
  // An img that does not load leaves the name of the airline in its place.
  const CK_NO_ART = ' onerror="this.parentNode.className+=\' no-art\'"';
  // (white: on a band staff painted dark, the white cut of the lettering, as
  // on every dark ground; where there is none, the name in letters)
  function ckNameSize(ems) { return ems * 5.4 > 42 ? Math.max(2.4, Math.min(4.4, 68 / ems)) : 5.4; }
  const CK_NAME_LINE = 1.08 * 1.14;   // a line of it, with the room its letters take over and under it
  // v24330 - how high the airline is in its own ems, in a place of its own: the
  // same for every airline, so that a place made for one has the next as large
  // as the header would (a long name in letters, on two lines, is a little higher)
  const CK_ART_HIGH = 8.9;
  function ckArtHigh(art, airline) {
    const ems = ckEms(airline.name);
    return / no-(art|letters)"/.test(art) && ems * 5.4 > 42 ? Math.max(CK_ART_HIGH, ckNameSize(ems) * CK_NAME_LINE * 2) : CK_ART_HIGH;
  }
  function ckAirlineArt(airline, white) {
    const code = airline.mark || '';
    // the name in letters: on one line, or on two when it is long
    const ems = ckEms(airline.name);
    const name = '<b class="ck-name' + (ems * 5.4 > 42 ? ' is-long' : '') + '" style="font-size:' + ckNameSize(ems).toFixed(2) + 'em">' + escapeHTML(airline.name) + '</b>';
    if (!code) return '<div class="ck-art no-art">' + name + '</div>';
    const img = function (cls, src) { return '<img class="' + cls + '" src="' + escapeHTML(src) + '" alt=""' + CK_NO_ART + '>'; };
    const ours = !Object.keys(wornBy(code)).length;
    if (ours && !white && CK_LOCKUPS.split(' ').indexOf(code) !== -1) return '<div class="ck-art is-lockup">' + img('ck-letters', '/logos/airlines/star-lockups/' + code + '.svg') + name + '</div>';
    if (ours && !white && ownValue(CK_LIGHT_ART, code)) return '<div class="ck-art">' + img('ck-letters', CK_LIGHT_ART[code]) + name + '</div>';
    const word = wordmarkOf(code);
    const emblem = emblemOf(code) || (ours ? page && ownValue(page.FIDS_SHARED_TILE, code) : '');
    const lettering = Array.isArray(word) && typeof word[white ? 1 : 0] === 'string' ? word[white ? 1 : 0] : '';
    const mark = typeof emblem === 'string' && emblem && !(ours && lettering && CK_LETTERING_ALONE.split(' ').indexOf(code) !== -1) ? '<img class="ck-mark" src="' + escapeHTML(emblem) + '" alt="" onerror="this.style.display=\'none\'">' : '';
    return '<div class="ck-art' + (lettering ? '' : ' no-letters') + '">' + mark + (lettering ? img('ck-letters', lettering) : '') + name + '</div>';
  }
  function ckAirportMark(context) {
    const iata = String(context.airport && context.airport.iata || '').toUpperCase();
    const said = escapeHTML(ckLangs(context).map(function (lang) { return airportSaid(ckIn(context, lang)); }).join(' | '));
    const src = safePicture(context.brandLogo) || /^data:image\//.test(context.brandLogo || '') ? context.brandLogo : ownValue(CK_AIRPORT_MARKS, iata);
    return src ? '<span class="ck-apmark" role="img" aria-label="' + said + '"><img src="' + escapeHTML(src) + '" alt=""></span>'
      : '<span class="ck-apmark is-code" role="img" aria-label="' + said + '">' + escapeHTML(ckShownCode(iata)) + '</span>';
  }
  function ckShownCode(iata) {
    if (page && typeof page.fidsDisplayIata === 'function') return String(page.fidsDisplayIata(iata));
    return iata === 'YHU' ? 'MET' : iata;   // js/host-airport.js fidsDisplayIata
  }
  function ckCity(iata) {
    const city = page && ownValue(page.FIDS_SHARED_CITY, iata);
    return typeof city === 'string' ? city.toLowerCase().replace(/(^|[\s\-'’(])(\p{L})/gu, function (all, before, letter) { return before + letter.toUpperCase(); }) : '';
  }

  // THE BAND OF THE LIST: its four colours and its light, in the winter snow,
  // at New Year, in the days of Acadia, and with no logo to take them from (fids-core.js HOLIDAY_BAND,
  // css/display-overrides.css). Else it wears the colours of the logo.
  const CK_BANDS = Object.freeze({ snow: '#071B3C #1D4C86 #1D4C86 #071B3C #F5FAFF', year: '#07101F #22385C #22385C #07101F #FFF8E8', acadia: '#003DA5 #003DA5 #D21034 #D21034 #ffffff', plain: '#0b1220 #10233f #10233f #0b1220 #ffffff' });
  function ckBandStops(iata, season) {
    const palette = season ? null : ckPalette(iata);
    return palette ? Colours.band(palette).concat('#ffffff') : CK_BANDS[season || 'plain'].split(' ');
  }
  function ckBandColours(iata, season, own) {
    const at = own || ckBandStops(iata, season);
    return '--ck-b1:' + at[0] + ';--ck-b2:' + at[1] + ';--ck-b3:' + at[2] + ';--ck-b4:' + at[3] + ';--ck-white:' + at[4] + ';';
  }
  // THE LIGHT OF THE BAND, as the list lays it out (fids-core.js
  // _fidsBandStops): solid colour under the words on both sides, light as wide
  // as the airport's mark, the fades between. Upright the mark stands at the
  // head of the band and the light with it. In the em of the band.
  const CK_LIGHT = Object.freeze({ s1: 32, m1: 39.5, w1: 47, w2: 53, m2: 60.5, s2: 68 });
  function ckLight(g) {
    const turn = 100 * Math.PI / 180, sx = Math.sin(turn), sy = -Math.cos(turn), along = g.wide * sx + g.high * sy;
    // the words have their own place on each side of the mark, and are held to it
    const half = g.high / 2, beside = (g.wide - g.middle) / 2 - 1.2;
    const from = function (width) { return Math.max(g.wide - 5.2 - width, g.tall ? 0 : g.wide - beside); };
    let at;
    if (g.tall) {
      const of = function (x, y) { return (((x - g.wide / 2) * sx + (y - half) * sy) / along + 0.5) * 100; };
      const w2 = of(3.4 + g.middle + 1.2, 12.4), s2 = Math.max(w2 + 1, Math.min(w2 + 21, of(from(g.end) - 1.2, 2.5)));
      at = { s1: 0, m1: 0, w1: 0, w2: w2, m2: (w2 + s2) / 2, s2: s2 };
    } else {
      at = Colours && Colours.stops({
        W: g.wide, H: g.high, pad: 1.2, fade: 0.8,
        left: [{ l: 5.2, r: Math.min(g.title, beside), t: half - Math.max(3.6, g.lines * 0.52), b: half + Math.max(3.6, g.lines * 0.52) }],
        right: [{ l: from(g.clock), r: g.wide - 5.2, t: half - 5, b: half + 5 }, { l: from(g.end), r: g.wide - 5.2, t: half + (g.low || 0), b: half + 5 }],
        mark: [{ l: (g.wide - g.middle) / 2, r: (g.wide + g.middle) / 2, t: half - 5.1, b: half + 5.1 }]
      }) || CK_LIGHT;
      // the whole mark stands in the light, however near the words come
      const least = ((g.middle / 2 + 0.4) * sx + 5.1 * sy) / along * 100;
      if (at.w2 - 50 < least) at = { s1: 49.2 - least, m1: 49.6 - least, w1: 50 - least, w2: 50 + least, m2: 50.4 + least, s2: 50.8 + least };
    }
    return {
      // beside a wide logo the first snow would be a sliver: it is left out
      thin: at.w1 - at.s1 < 4,
      css: Object.keys(CK_LIGHT).map(function (stop) { return '--ck-' + stop + ':' + at[stop].toFixed(1) + '%;'; }).join(''),
      // where the colour is deep enough again beside the mark: the place of the year
      from: g.wide / 2 + ((Math.min(at.m2, at.w2 + 4) / 100 - 0.5) * along - (g.tall ? 7 - half : 0) * sy) / sx + 0.8
    };
  }
  function airlineBrandContent(module, context) {
    const props = module.props || {};
    const chosen = context.checkin && context.checkin.airline || airlineOf(props.airline);
    // a code the boards have no name for is never shown bare
    const airline = chosen && chosen.name ? chosen : null;
    if (airline && airline.mark === undefined) airline.mark = ckMark(airline);
    const box = ckBox(module, context, 100, 18);
    const tall = box.w / box.h < 4;
    // v24287 — the pieces staff left out (studio-schema.js CHECKIN_HEAD_PIECES):
    // the airline, its logo or its name, always stays
    const has = { clock: props.showClock !== false, date: props.showDate !== false, desks: props.showCounters !== false, title: props.showTitle !== false };
    const title = has.title ? ckWord('checkinWord', context) : [];
    const longest = ckLongest(title);
    const langs = ckLangs(context);
    const dates = has.date ? ckDays(context) : [];
    const clock = has.clock ? escapeHTML(ckClock(context, ckLead(context)).replace(/\s+/g, '').toUpperCase()) : '';
    const typed = has.desks && props.counters ? ckTyped(props.counters, context) : [];
    // upright, the signs of the counters stand right under it: only what staff
    // typed is said again
    const counters = typed.length || tall || !has.desks ? typed : ckCountersSaid(props, context);
    // (v24330: taken apart it keeps the colours and the ribbon of the season. The
    // year, the countdown and the snow beside the airline need room, which its
    // pieces have; and it is measured for them as on any other day, forPieces)
    const bare = props.bare === true, days = !context.forPieces, falls = days && ckSnow(context), turns = days && !falls ? ckNewYear(context) : null;
    const snow = falls && !bare, year = bare ? null : turns;
    const season = falls ? ' has-snow' : turns ? ' has-year' : '';
    const ribbon = season ? '<i class="ck-ribbon" aria-hidden="true"></i>' : '';
    const flakes = snow ? '<i class="ck-flakes" aria-hidden="true"></i>' : year ? ckYearContent(year) : '<i class="ck-gap" aria-hidden="true"></i>';
    const words = function (px) { return '<div class="ck-words" data-fit style="font-size:' + px.toFixed(2) + 'em">' + ckStack(title, 'ck-word') + '</div>'; };
    const side = function (px) { return '<div class="ck-words is-side" data-fit style="font-size:' + px.toFixed(2) + 'em">' + ckSide(title, 'ck-word') + '</div>'; };
    let date = has.date ? '<span class="ck-date" data-fit>' + ckSide(dates) + '</span>' : '';
    let desks = counters.length ? '<span class="ck-range" data-fit>' + ckSide(counters) + '</span>' : '';
    let dateAt = '';   // the size of the date beside the year
    const iata = String(context.airport && context.airport.iata || '').toUpperCase();
    // the band in a colour staff chose: its words in black or in white, whichever reads
    const paint = ckPaint(Object.assign({}, context, { checkin: Object.assign({}, context.checkin, { airline: airline }) }));
    const ownBand = paint.own ? paint.band : '';
    // the counters: on the bar under the band; upright, in the tab under the
    // title, or on the bar when there is no title (no tab)
    const inBar = !!desks && !(tall && has.title);
    const left = (has.title ? '' : ' no-tab') + (has.date || inBar ? '' : ' no-bar');
    const open = function (kind, em, light) {
      // (taken apart, its words stand where they are in every language, and so
      // do its tab and its light: on the side that was kept)
      return '<div' + (props.bare === true ? ' dir="' + (props.tabSide === 'left' ? 'rtl' : 'ltr') + '"' : '') + ' class="ck-head ' + kind + (tall ? ' is-tall' : '') + (props.bare === true ? ' is-bare' : '') + season + (airline ? left : '') + '" style="font-size:' + em.toFixed(4) + 'em;' + ckVars(Object.assign({}, context, { checkin: Object.assign({}, context.checkin, { airline: airline }) })) +
        (airline ? '' : (ownBand ? '--ck-b1:' + ownBand + ';--ck-b2:' + ownBand + ';--ck-b3:' + ownBand + ';--ck-b4:' + ownBand + ';--ck-white:#ffffff;color:' + paint.bandInk + ';' : ckBandColours(iata, falls ? 'snow' : turns ? 'year' : ckAcadian(context) ? 'acadia' : '', props.four)) + dateAt) + (light || '') + '">';
    };
    if (airline) {
      // the gate sign at the size of this band: 1em is its 10 px (with no tab,
      // the band alone)
      const em = tall ? Math.min(box.w / 860, box.h / 240) : Math.min(box.h / 139, box.w / 10 / ((snow ? 92 : year ? 97 : 84) + (has.title ? longest * 5 + 7 : 0)));
      const room = tall ? box.h / em / 10 - 14.6 - (desks ? 3 : 0) : 0;
      const wide = box.w / em / 10 - 8;
      const one = Math.min(room * 0.6, wide / ckTogether(title)), two = Math.min(room / title.length * 0.84, wide / longest);
      const large = title.length > 1 ? 5 : Math.min(8, 40 / longest);
      const tab = tall ? (title.length === 1 || one >= two ? side(one) : words(two)) : words(large);
      if (inBar) {
        // the counters and the date stand on one bar beside the tab, in one
        // size: the largest both have room for (with no tab, the whole bar;
        // upright, the bar under the band, as large as the date is there)
        const letters = [dates, counters].reduce(function (sum, halves) { return sum + ckTogether(halves) + Math.max(0, halves.length - 1) * 0.38; }, 0);
        const reserve = tall ? 9.4 : has.title ? longest * large + 15.2 : 8.4;
        const bar = ' data-fit data-fit-group="' + escapeHTML(module.id + ':bar') + '" style="font-size:' + Math.min(tall ? 2.15 : 1.95, (box.w / em / 10 - reserve) / letters).toFixed(3) + 'em"';
        date = has.date ? '<span class="ck-date"' + bar + '>' + ckSide(dates) + '</span>' : '';
        desks = '<span class="ck-range"' + bar + '>' + ckSide(counters) + '</span>';
      }
      const flat = CK_FLAT_BANDS.split(' ').indexOf(airline.mark || '') !== -1 || !!ownBand;
      const now = ckAirportMark(context) + (has.clock ? '<i class="ck-bar" aria-hidden="true"></i><b class="ck-clock" data-fit>' + clock + '</b>' : '');
      const bar = has.date || inBar ? '<div class="ck-datebar">' + (inBar ? desks : '<i class="ck-gap"></i>') + date + '</div>' : '';
      const tabbed = has.title ? '<div class="ck-tab">' + tab + (tall ? desks : '') + '</div>' : '';
      return open('is-airline', em) + '<div class="ck-band' + (flat ? '' : ' has-folds') + '"' + (ownBand ? ' style="color:' + paint.bandInk + '"' : '') + '>' + ckAirlineArt(airline, ownBand && paint.bandInk === '#FFFFFF') + flakes +
        '<div class="ck-now">' + now + '</div>' + ribbon + '</div>' + bar + tabbed + '</div>';
    }
    // no airline: the band of the departures list, the airport in its middle
    const logo = airportRecord(context.airport && context.airport.iata).logo;
    const src = safePicture(context.brandLogo) || /^data:image\//.test(context.brandLogo || '') ? context.brandLogo : logo && safePicture(logo.url) ? logo.url : '';
    const mark = src || ownValue(CK_AIRPORT_MARKS, iata), name = ckCity(iata) || airportSaid(context);
    const centre = mark
      ? ckAirportMark(Object.assign({}, context, { brandLogo: src }))
      : '<span class="ck-apmark is-name"><b>' + escapeHTML(ckShownCode(iata)) + '</b><small>' + escapeHTML(name) + '</small></span>';
    const em = tall ? Math.min(box.w / 760, box.h / 250) : box.h / 133;
    const wide = box.w / em / 10, high = box.h / em / 10;
    // how wide the airport stands in the middle, and the words beside it: to 41
    // of 100 of the band at most, and clear of a wide logo
    // (as large as the airport has its logo on the boards: fids-core.js _fidsApLogoScale)
    const part = logo && src === logo.url && { medium: 0.85, small: 0.7 }[logo.size] || 1;
    const most = Math.min(24, wide * (tall ? 0.34 : 0.22)) * part;
    const middle = mark ? Math.min(most, 10.2 * part * ckShape(mark)) : Math.max(ckEms(ckShownCode(iata)) * 5, Math.min(18.4, ckEms(name) * 2.3));
    const reach = Math.min(wide * 0.41, (wide - middle) / 2 - Math.min(3, wide * 0.025));
    const size = tall ? 0 : Math.max(0.6, Math.min(title.length > 1 ? 5.4 : 7.4, (reach - 15.5) / longest));
    // the light of the band for words at its end as wide as this
    // (the date in one line stands low beside it, under the clock)
    const hour = ckEms(clock) * (tall || desks ? 5.6 : 7) * 1.1;
    const lightFor = function (end) { return ckLight({ tall: tall, wide: wide, high: high, middle: middle, title: 15.5 + longest * size, lines: title.length * size, clock: Math.min(hour, end), end: end, low: year ? -1 : desks ? 0 : 1.4 }); };
    let end = Math.max(hour, tall ? ckLongest(dates) * 2.5 : Math.max(ckTogether(dates), ckTogether(counters)) * 1.95);
    const row = tall ? box.h / em / 10 - 14.5 - (desks ? 3 : 0) : 0;
    const one = Math.min(row * 0.6, (wide - 8) / ckTogether(title)), two = Math.min(row / title.length * 0.84, (wide - 8) / longest);
    let pieces = falls ? (!tall && lightFor(end).thin ? '' : '<i class="ck-flakes" aria-hidden="true"></i>') + '<i class="ck-flakes is-second" aria-hidden="true"></i>' : '';
    if (year) {
      // between the white behind the airport and the clock, the date under the
      // clock in two lines to leave the room: as wide as the date of either of
      // the two days leaves it, so nothing moves aside at midnight
      const now = Number.isFinite(context.nowMs) ? context.nowMs : Date.now();
      const longDate = Math.max.apply(null, [now, now + (year.eve ? 1 : -1) * 86400000].map(function (day) {
        const at = Object.assign({}, context, { clock: null, nowMs: day });
        return Math.max.apply(null, langs.map(function (lang) { return ckEms(ckDate(at, lang)); }));
      }));
      const hours = ckEms('10:00PM') * (tall ? 5.6 : desks ? 4.1 : 6.2) * 1.12;
      const from = lightFor(hours).from;
      // a long date (Donnerstag, 31. Dezember), or the counters in two long
      // words, are made a little smaller where the year would not have its room
      const line = Math.max(longDate, tall ? 0 : ckTogether(counters));
      const under = Math.max(tall ? 1.95 : 1.7, Math.min(tall ? 2.5 : 1.95, (wide - from - 6.6 - 15) / line / 1.05));
      dateAt = '--ck-date:' + under.toFixed(3) + 'em;';
      end = Math.max(line * under * 1.05, hours);
      const aside = end + 5.2 + 1.4;
      pieces = ckYearContent(year, 'inset-inline-start:' + from.toFixed(2) + 'em;width:' + Math.max(0, wide - aside - from).toFixed(2) + 'em') + (year.eve || tall ? '' : ckYearArt('burst', 'ck-ny-burst ck-ny-far'));
    }
    const stacked = tall || !!year;
    // (a piece left out leaves its place empty: the airport stays in the middle)
    return open('is-airport' + (desks && !tall ? ' has-desks' : ''), em, '--ck-logo:' + most.toFixed(2) + 'em;--ck-logo-h:' + (10.2 * part).toFixed(2) + 'em;' + lightFor(end).css) + '<i class="ck-silk" aria-hidden="true"></i>' +
      (tall ? '' : '<div class="ck-title">' + (has.title ? '<i class="ck-ico ck-ico-pass" aria-hidden="true"></i>' + words(size) : '') + '</div>') + pieces + centre +
      '<div class="ck-now">' + (has.clock ? '<b class="ck-clock" data-fit>' + clock + '</b>' : '') + (has.date ? '<span class="ck-date" data-fit>' + (stacked ? ckStack(dates) : ckSide(dates)) + '</span>' : '') + (tall ? '' : desks) + '</div>' +
      (tall ? (has.title || desks ? '<div class="ck-title">' + (has.title ? title.length === 1 || one >= two ? side(one) : words(two) : '') + desks + '</div>' : '') : '') + ribbon + '</div>';
  }

  // ── THE FLIGHTS ─────────────────────────────────────────────────────────
  // The next departures, written as the departures list writes them: the mark
  // and the number, the city with its airport and code, the time, the gate,
  // the status in the words and the row colours of the boards. As many rows as
  // stand in the part at a size read from across a hall; with one flight, the
  // cards of the gate sign.
  function ckFlight(row, context, all) {
    const raw = String(row[0] == null ? '' : row[0]).trim();
    const code = airlineCode(raw);
    const number = raw.replace(/\s+/g, '');
    const said = String(row[1] == null ? '' : row[1]);
    const iata = (said.match(/\(([A-Z0-9]{3,4})\)\s*$/) || [])[1] || '';
    const subs = page && ownValue(page.FIDS_SHARED_SUBLINE, iata);
    const sub = typeof subs === 'string' ? subs : subs && subs.subKey && Strings ? Strings.bs(subs.subKey, ckLead(context)) : '';
    let city = said.replace(/\s*\([A-Z0-9]{3,4}\)\s*$/, '').trim();
    if (sub && city.toLowerCase() !== sub.toLowerCase() && city.toLowerCase().endsWith(' ' + sub.toLowerCase())) city = city.slice(0, -sub.length - 1).replace(/[\s·-]+$/, '');
    const minutes = timeToMinutes(row[3]);
    const shown = minutes === null || !Strings ? String(row[3] == null ? '' : row[3]) : Strings.clockText(ckTwo(minutes), ckLead(context));
    const clock = /^(\d{1,2}:\d{2})\s*([ap]m)?$/i.exec(shown) || [shown, shown, ''];
    const key = Object.prototype.hasOwnProperty.call(STATUS_KEYS, row[4]) ? STATUS_KEYS[row[4]] : '';
    const status = key ? ckWord(key, context) : context.strictWords || !row[4] ? [] : [{ lang: 'en', text: String(row[4]), html: escapeHTML(row[4]) }];
    const airline = airlineFromFlight(raw);
    // (an airport may have given one cut of two: where the other is asked for, the
    // name stands in letters)
    const word = all ? wordmarkOf(code) : null, lettering = word && (word[0] || word[1]) ? word : null, both = !!lettering && !!lettering[0] && !!lettering[1];
    return {
      code: code, art: airlineArt(code), lettering: lettering, name: all && !both ? airline.name : '',
      // beside the lettering of its airline a number has no code, as on the list
      number: all && (both || airline.name) ? number.slice(code.length) : number, whole: number,
      city: city, sub: sub && sub.toLowerCase() !== city.toLowerCase() ? sub : '', iata: iata ? ckShownCode(iata) : '',
      time: clock[1], half: (clock[2] || '').toUpperCase(), gate: row[2] && row[2] !== '—' ? String(row[2]) : '', status: status, state: ownValue(CK_STATE, row[4]) || '', raw: row[4]
    };
  }
  function ckTile(flight) {
    return '<span class="ck-tile">' + (flight.art ? '<img src="' + escapeHTML(flight.art) + '" alt=""' + orOurs(flight.code, 'square') + '>' : '') + '</span>';
  }
  function ckWho(flight, group, light) {
    // the dark cut on the yellow and the orange row and on a light one, the
    // white cut on the others
    const cut = flight.lettering && (flight.state ? flight.state === 'late' || flight.state === 'final' : light) ? flight.lettering[0] : flight.lettering && flight.lettering[1];
    const said = airlineFromFlight(flight.code).name, its = Schema.KIT.cuts.slice(1).find(function (one) { return cut && cut === wornBy(flight.code)[one]; });
    return ckTile(flight) + (cut ? '<span class="ck-lettering"><img src="' + escapeHTML(cut) + '" alt="' + escapeHTML(said) + '"' + (its ? orItsName(flight.code, its) + '><b class="ck-in-letters" data-fit>' + escapeHTML(said) + '</b>' : '>') + '</span>'
      : flight.name ? '<span class="ck-said" data-fit' + group('name') + '>' + escapeHTML(flight.name) + '</span>' : '') +
      '<span class="ck-number" data-field="flight" data-fit' + group('flight') + '>' + escapeHTML(flight.number) + '</span>';
  }
  function ckPlace(flight, under) {
    const place = '<span class="ck-city">' + escapeHTML(flight.city) + '</span>';
    if (under && flight.sub) return '<bdi dir="ltr">' + place + (flight.iata ? '<span class="ck-code"><i>|</i> ' + escapeHTML(flight.iata) + '</span>' : '') + '<small class="ck-sub is-under">' + escapeHTML(flight.sub) + '</small></bdi>';
    return '<bdi dir="ltr">' + place + (flight.sub ? '<small class="ck-sub"><i>·</i> ' + escapeHTML(flight.sub) + '</small>' : '') + (flight.iata ? '<span class="ck-code"><i>|</i> ' + escapeHTML(flight.iata) + '</span>' : '') + '</bdi>';
  }
  const ckClockTime = function (flight) { return '<bdi dir="ltr">' + escapeHTML(flight.time) + (flight.half ? '<small>' + escapeHTML(flight.half) + '</small>' : '') + '</bdi>'; };

  function flightAssignmentContent(module, context) {
    const own = airlineOf(module.props && module.props.airline);
    const airline = own || (context.checkin ? context.checkin.airline : null);
    const all = context.checkin ? context.checkin.departures : context.rows && context.rows.departures || [];
    const box = ckBox(module, context, 96, 38);
    const open = function (kind, more) { return '<div class="ck-flights' + kind + '" style="' + ckVars(context) + (more || '') + '">'; };
    const list = rowsOfAirline(all, airline);
    if (!list.length) {
      if (context.rowsPending) return open(' is-waiting') + '</div>';
      const words = ckWord(context.feedDown ? 'feedUnavailable' : 'appNoDep', context);
      const size = Math.min(84, box.h * 0.2, (box.w - 120) / Math.max(1, ckLongest(words)));
      return open(' is-none') + '<div class="ck-none" data-fit style="font-size:' + ckEm(size) + '"><i class="ck-ico ck-ico-away" aria-hidden="true"></i><span>' + ckStack(words) + '</span></div></div>';
    }
    // v24330 - in the row staff laid out: as many as they chose, and no second page
    const laid = ownRow(module, context);
    if (laid) return '<div class="ck-own" style="' + ckVars(context) + '">' + ownTable(module, context, laid, list.slice(0, listPage(module.props)).map(function (row) { return { row: row }; }), 1, 0, '') + '</div>';
    const many = !airline || (!airline.code && !airline.mark);
    const group = function (key) { return ' data-fit-group="' + escapeHTML(module.id + ':' + key) + '"'; };
    // v24287 — the pieces staff left out, and the flights as boxes
    const shows = ckColumns(module.props);
    const boxes = module.props && module.props.view === 'boxes';
    if (list.length === 1 && box.h >= 240) return ckCards(ckFlight(list[0], context, false), module, context, box, open, group, shows);
    if (boxes) return ckBoxes(list, many, module, context, box, open, group, shows);

    const heads = { who: ckWord('colFlight', context), city: ckWord('destinationWord', context), time: ckWord('colTime', context), gate: ckWord('gateWord', context), status: ckWord('colStatus', context) };
    const HEAD = 30, HEADROW = shows.heads ? 50 : 0, PAD = 24, GAP = 28;
    // what is shown beside the flight, in the order of the list
    const SHOWN = { city: shows.destination, time: shows.time, gate: shows.gate, status: shows.status };
    const beside = ['city', 'time', 'gate', 'status'].filter(function (key) { return SHOWN[key]; });
    // The largest type at which the widest of the rows fits. In a narrow part
    // (an upright TV) a flight is two lines: what it is, when and where, then
    // the city and the status; three where a long city leaves the status no
    // room beside it. `under`: one line, the name of the airport under its
    // city, where the two beside each other would make the row too small.
    const plan = function (lines, count, under) {
      const two = lines > 1;
      // two lines need something on the second: the city or the status; three, both
      if (two && !SHOWN.city && !SHOWN.status || lines > 2 && !(SHOWN.city && SHOWN.status) || under && !SHOWN.city) return null;
      const flights = list.slice(0, count).map(function (row) { return ckFlight(row, context, many); });
      const rowH = (box.h - HEADROW) / count;
      const widest = function (read) { return Math.max.apply(null, flights.map(read)); };
      const roomy = function (wide) { return wide * (under ? 1 : 1.03) + 4; };   // what a letter may be wider than its measure
      const head = function (key) { return shows.heads ? ckTogether(heads[key]) * HEAD : 0; };
      const closer = function (px) { return under ? Math.min(GAP, Math.max(20, px * 0.5)) : GAP; };
      const small = function (px) { return Math.max(30, two ? px * 0.8 : Math.min(px * 0.8, rowH * 0.37)); };
      for (let px = Math.floor(Math.min(rowH * [0.54, 0.3, 0.235][lines - 1], 84)); px >= 30; px -= 1) {
        const name = widest(function (f) { return Math.max(f.lettering ? 7 : 0, f.name ? Math.min(9, ckEms(f.name)) : 0); });
        const who = px * (1.8 + (name ? name + 0.65 : 0) + widest(function (f) { return ckEms(f.number); }));
        const city = function (f) {
          const named = ckEms(f.city) * px + (f.iata ? (ckEms(f.iata) + 0.95) * px : 0), sub = f.sub ? ckEms(f.sub) * Math.max(30, px * 0.8) : 0;
          return under ? Math.max(named, sub) : named + (f.sub ? sub + 0.75 * Math.max(30, px * 0.8) : 0);
        };
        const time = SHOWN.time ? roomy(Math.max(head('time'), widest(function (f) { return ckEms(f.time) * px + (f.half ? (ckEms(f.half) + 0.16) * Math.max(30, px * 0.6) : 0); }))) : 0;
        const gate = SHOWN.gate ? roomy(Math.max(head('gate'), widest(function (f) { return ckEms(f.gate || '—') * px; }))) : 0;
        const said = function (f) { return two ? ckTogether(f.status) * small(px) : ckLongest(f.status) * (f.status.length > 1 ? small(px) : px * 0.92); };
        const status = SHOWN.status ? roomy(Math.max(head('status'), widest(said))) : 0;
        const first = roomy(Math.max(who, head('who')));
        const lineTwo = function (f) { return SHOWN.city && SHOWN.status ? lines > 2 ? roomy(Math.max(city(f), said(f))) : roomy(city(f)) + GAP * 1.4 + roomy(said(f)) : SHOWN.city ? roomy(city(f)) : roomy(said(f)); };
        const total = PAD * 2 + (two ? Math.max(first + time + gate + GAP * ((SHOWN.time ? 1 : 0) + (SHOWN.gate ? 1 : 0)), widest(lineTwo))
          : first + (SHOWN.city ? roomy(Math.max(widest(city), head('city'))) : 0) + time + gate + status + closer(px) * beside.length);
        if (total <= box.w || px === 30) return { lines: lines, two: two, under: under, gap: closer(px), count: count, px: px, rowH: rowH, small: small(px), first: first, time: time, gate: gate, status: status, flights: flights, fits: total <= box.w };
      }
      return null;
    };
    const slotsOf = function (room) { return Math.min(CHECKIN_FLIGHTS_MAX, list.length, Math.max(1, Math.floor((box.h - HEADROW + 1) / room))); };
    const ROOM = [88, 132, 156];   // how tall a flight is on one, two and three lines
    let best = null;
    for (let lines = 1; lines <= 3 && !(best && best.fits && best.px >= 36); lines += 1) {
      let next = plan(lines, slotsOf(ROOM[lines - 1]));
      if (lines === 1 && next && !(next.fits && next.px >= 36)) {
        const under = plan(1, next.count, true);
        if (under && under.fits && under.px >= 36) next = under;
      }
      if (next && (!best || (next.fits && (!best.fits || next.px > best.px)))) best = next;
    }
    // a few flights on a tall part: one line more where it makes them larger. In
    // place of two lines the airport goes under its city, where that is as large
    // within a little: the rows of the list, not one that is empty in its middle.
    for (let lines = best ? best.lines + 1 : 4; lines <= 3 && best.fits && best.rowH >= ROOM[lines - 1]; lines += 1) {
      const next = plan(lines, best.count);
      if (!next || !next.fits || next.px < best.px * 1.15) continue;
      const under = lines === 2 ? plan(1, best.count, true) : null;
      best = under && under.fits && under.px * 1.15 >= next.px ? under : next;
    }
    if (!best) best = { lines: 1, two: false, count: 1, px: 30, rowH: box.h - HEADROW, small: 30, first: 220, time: SHOWN.time ? 150 : 0, gate: SHOWN.gate ? 120 : 0, status: SHOWN.status ? 200 : 0, flights: [ckFlight(list[0], context, many)] };
    const px = function (n) { return 'calc(' + n.toFixed(1) + ' * var(--dp))'; };
    // with no city the room left over is the flight's
    const tracks = (best.two ? ['minmax(0,1fr)'].concat(SHOWN.time ? [px(best.time)] : [], SHOWN.gate ? [px(best.gate)] : [])
      : [SHOWN.city ? px(best.first) : 'minmax(' + px(best.first) + ',1fr)'].concat(SHOWN.city ? ['minmax(0,1fr)'] : [], SHOWN.time ? [px(best.time)] : [], SHOWN.gate ? [px(best.gate)] : [], SHOWN.status ? [px(best.status)] : [])).join(' ');
    const paint = ckPaint(context);
    const headHTML = function (key, end) { return '<span class="ck-cell"><span class="ck-h' + (end ? ' ck-h-end' : '') + '" data-fit' + group('heads') + '>' + ckSide(heads[key]) + '</span></span>'; };
    const rows = best.flights.map(function (flight, index) {
      const who = '<span class="ck-who">' + ckWho(flight, group, ckLum(index % 2 ? paint.evenInk : paint.oddInk) < 120) + '</span>';
      const city = SHOWN.city ? '<span class="ck-to" data-field="city" data-fit' + group('city') + '>' + ckPlace(flight, best.under) + '</span>' : '';
      const when = (SHOWN.time ? '<span class="ck-time" data-field="time" data-fit' + group('time') + '>' + ckClockTime(flight) + '</span>' : '') +
        (SHOWN.gate ? '<span class="ck-gate' + (flight.gate ? '' : ' is-none') + '" data-field="gate" data-fit' + group('gate') + '>' + escapeHTML(flight.gate || '—') + '</span>' : '');
      const status = SHOWN.status ? '<span class="ck-status' + (flight.status.length > 1 ? ' is-pair' : '') + '" data-field="status" data-fit' + group('status') + '>' + (best.two ? ckSide(flight.status) : ckStack(flight.status)) + '</span>' : '';
      return '<div class="ck-row' + (flight.state ? ' is-' + flight.state : '') + (index % 2 ? ' is-even' : '') + rowSceneClass(context, flight.raw) + '">' +
        (best.two ? '<div class="ck-line-one">' + who + when + '</div><div class="ck-line-two">' + city + (best.lines > 2 ? '</div><div class="ck-line-two">' : '') + status + '</div>' : who + city + when + status) + '</div>';
    }).join('');
    // the last title shown stands at the end, as the status does
    const last = best.two ? (SHOWN.gate ? 'gate' : SHOWN.time ? 'time' : 'who') : beside.length ? beside[beside.length - 1] : 'who';
    const titles = shows.heads ? '<div class="ck-cols">' + headHTML('who') + (best.two ? '' : SHOWN.city ? headHTML('city') : '') + (SHOWN.time ? headHTML('time', best.two && last === 'time') : '') + (SHOWN.gate ? headHTML('gate', best.two) : '') + (!best.two && SHOWN.status ? headHTML('status', true) : '') + '</div>' : '';
    return open((best.two ? ' is-two' : '') + (many ? ' is-all' : ''), '--ck-px:' + best.px + (best.under ? ';--ck-gap:' + px(best.gap) : '') + ';--ck-small:' + best.small.toFixed(1) + ';--ck-tracks:' + tracks + ';--ck-lines:' + (best.lines > 2 ? Math.max(best.px * 0.16, best.rowH * 0.05) : Math.max(best.px * 0.3, best.rowH * 0.1)).toFixed(1) + ';') +
      titles + rows + '</div>';
  }

  // the badge of an airline, as its gate sign has it in the first disc: its emblem,
  // or its code in letters
  function badgeOf(code) {
    const own = ckGate(code);
    return { disc: own.disc, ink: own.discInk, letters: own.art ? '' : code, how: own.art ? ' ' + own.how : '',
      html: own.art ? '<img src="' + escapeHTML(own.art) + '" alt=""' + (own.white ? ' style="filter:brightness(0) invert(1)"' : '') + (wornBy(code).square ? orOurs(code, 'square') : ' onerror="this.style.visibility=\'hidden\'"') + '>' : '<b>' + escapeHTML(code) + '</b>' };
  }
  // v24334 - A SIGN, alone or in a circle (studio-schema.js SIGNS). The drawings are
  // those of the boards (logos/icons); the circle and the badge are those of the
  // gate signs, for each airline.
  const SIGN_FILES = Object.freeze({ plane: 'plane', takeoff: 'takeoff', landing: 'landing', clock: 'timer', alarm: 'bell', ticket: 'boarding-pass', bags: 'suitcase', people: 'passengers', home: 'home', arrow: 'arrow-diagonal' });
  const SIGN_BLUE = '#2f8df4';
  function signRow(module, context) { return Schema.hasPieces(context.family) ? flightOf(context, Schema.flightSide(context.family, module.props)) : null; }
  // the colour of its circle, and of what stands on it there (none: no circle)
  function signDisc(module, context) {
    const props = module.props || {};
    if (Schema.signRound(props) === 'none') return null;
    const row = Schema.signShows(props) === 'emblem' || props.fillFrom === Schema.AIRLINE_COLOUR ? signRow(module, context) : null, code = row ? airlineFromFlight(row[0]).code : '';
    if (code) { const own = badgeOf(code); return { ground: own.disc, ink: own.ink }; }
    const fill = safeColor(props.fill, SIGN_BLUE).slice(0, 7);
    return { ground: fill, ink: ckContrast('#ffffff', fill) >= 3 ? '#ffffff' : '#0b2545' };
  }
  function signInk(module, context) {
    // (alone on a circle that is a part of its own, or on a card: the colour of what stands there)
    const disc = signDisc(module, context) || underOf(module, context, true), usual = disc.ink || inkOf(module, context, pieceInk(context.screenGround, null), true);
    return safeColor((module.props || {}).color, usual);
  }
  // the badge and the code that go by the flight of the screen
  function signOfFlight(module, context) {
    const row = signRow(module, context), air = row ? airlineFromFlight(row[0]).code : '', written = row && /\(([A-Z0-9]{3,4})\)\s*$/.exec(row[1] || '');
    return { badge: air ? badgeOf(air) : null, code: row ? String((row.facts || {}).code || written && written[1] || '') : '' };
  }
  function signContent(module, context) {
    const props = module.props || {}, shows = Schema.signShows(props), round = Schema.signRound(props), disc = signDisc(module, context), room = boxOf(module, context);
    const its = shows === 'emblem' || shows === 'code' ? signOfFlight(module, context) : {}, badge = shows === 'emblem' && its.badge, code = shows === 'code' && its.code || badge && badge.letters || '';
    if (shows === 'emblem' && !badge) return standsHere(context, 'airline-badge');
    if (shows === 'code' && !code) return standsHere(context, 'airport-code');
    ckFace = ckFaceWidth(context);
    const side = Math.min(room.w, room.h), letters = code ? (disc ? Math.min((code.length > 3 ? 0.3 : 0.36) * side, 0.82 * side / ckEms(code)) : Math.min(room.h, 0.96 * room.w / ckEms(code))) : 0;
    const inner = shows === 'circle' ? '' : badge && !badge.letters ? badge.html : code ? '<b style="font-size:' + letters.toFixed(3) + 'cqw">' + bdi(code) + '</b>' :
      symbolHTML(SIGN_FILES[shows], shows === 'arrow' ? 'transform:rotate(' + (45 * (Schema.SIGN_POINTS.indexOf(props.points || 'n') - 1)) + 'deg)' : '');
    return '<div class="fx-sign is-' + (props.align === 'left' || props.align === 'right' ? props.align : 'center') + '" aria-hidden="true" style="font-family:' + escapeHTML(ckFont(context)) + ';color:' + signInk(module, context) + '">' +
      '<span class="fx-sign-round' + (disc ? ' is-' + round : ' is-bare') + (badge ? badge.how : '') + '" style="font-size:' + side.toFixed(3) + 'cqw;' + (disc ? 'background:' + disc.ground + ';' : code ? 'width:auto;' : '') + '">' + inner + '</span></div>';
  }
  // One flight: the cards of the gate sign, each with its label on a tab.
  // v24287 — a card staff left out is not drawn: the others share its line
  // (or its line goes, and the lines left are taller); with no titles the
  // cards have no tab.
  function ckCardLines(narrow, shows) {
    const on = { flight: true, city: shows.destination, time: shows.time, gate: shows.gate, status: shows.status };
    const weight = narrow ? { flight: 7, gate: 5, city: 12, time: 7, status: 5 } : { flight: 4, city: 8, time: 4, gate: 3, status: 5 };
    const order = (narrow ? ['flight', 'gate', 'city', 'time', 'status'] : ['flight', 'city', 'time', 'gate', 'status']).filter(function (key) { return on[key]; });
    let lines = [];
    if (narrow) order.forEach(function (key) { const last = lines[lines.length - 1]; if (key !== 'city' && last && last.length === 1 && last[0] !== 'city') last.push(key); else lines.push([key]); });
    else lines = order.length > 3 ? [order.slice(0, 2), order.slice(2)] : [order];
    const spans = {};
    lines.forEach(function (line) {
      const sum = line.reduce(function (all, key) { return all + weight[key]; }, 0);
      let left = 12;
      line.forEach(function (key, index) { spans[key] = index === line.length - 1 ? left : Math.max(1, Math.round(weight[key] * 12 / sum)); left -= spans[key]; });
    });
    return { lines: lines.length, order: order, spans: spans };
  }
  function ckCards(flight, module, context, box, open, group, shows) {
    const narrow = box.w < 1300;
    const laid = ckCardLines(narrow, shows || ckColumns({}));
    const lines = laid.lines;
    const GAP = 14;
    const rowH = (box.h - GAP * (lines - 1)) / lines;
    const titled = !shows || shows.heads;
    const tab = titled ? Math.min(52, Math.max(42, rowH * 0.25)) : 0;
    const orb = Math.min(rowH * 0.5, narrow ? 100 : 112);
    const cell = function (key, label, spans, icon, value, ems, cls, max) {
      const width = (box.w - GAP * (12 - 1)) / 12 * spans + GAP * (spans - 1) - orb - 62;
      const size = Math.min((rowH - tab) * (max || 0.78), width / Math.max(0.6, ems));
      return '<div class="ck-card ck-card-' + key + '" style="grid-column:span ' + spans + '"><span class="ck-orb' + (icon.cls || '') + '"' + (icon.style ? ' style="' + icon.style + '"' : '') + '>' + icon.html + '</span>' + (titled ? '<span class="ck-label' + (icon.note ? ' is-note' : '') + '" data-fit' + group('labels') + '>' + ckSide(label) + '</span>' : '') +
        '<span class="ck-value' + (cls || '') + '" data-field="' + key + '" data-fit style="font-size:' + ckEm(size) + '">' + value + '</span></div>';
    };
    const ico = function (name, note) { return { html: '<i class="ck-ico ck-ico-' + name + '"></i>', note: note }; };
    // the first disc: the emblem of its airline as its gate sign has it there,
    // or its code in letters
    const badge = badgeOf(flight.code), emblem = { style: '--ck-disc:' + badge.disc + ';--ck-disc-ink:' + badge.ink, cls: badge.how, html: badge.html };
    // a change is told on the tab too, as on the gate sign
    const late = flight.state === 'late', moved = late || flight.state === 'off' || flight.state === 'away';
    const good = statusClass(flight.raw);
    const tone = good === 'status-bad' ? ' is-bad' : flight.state === 'late' || flight.state === 'final' || flight.state === 'shut' ? ' is-warn' : good === 'status-plain' ? '' : ' is-good';
    const at = laid.spans;
    const made = {
      flight: function () { return cell('flight', ckWord('colFlight', context), at.flight, emblem, '<bdi dir="ltr">' + escapeHTML(flight.whole) + '</bdi>', ckEms(flight.whole)); },
      city: function () { return cell('city', ckWord('destinationWord', context), at.city, flight.iata ? { html: '<b>' + escapeHTML(flight.iata) + '</b>' } : ico('ring'), ckPlace(Object.assign({}, flight, { iata: '' })), ckEms(flight.city) + (flight.sub ? (ckEms(flight.sub) + 0.8) * 0.6 : 0)); },
      time: function () { return cell('time', ckWord('appDepTime', context), at.time, ico('away', late), '<bdi dir="ltr">' + escapeHTML(flight.time + flight.half.toLowerCase()) + '</bdi>', ckEms(flight.time + flight.half.toLowerCase()), late ? ' is-warn' : ''); },   // 1:45pm, as on the gate sign
      gate: function () { return cell('gate', ckWord('gateWord', context), at.gate, ico('pass'), escapeHTML(flight.gate || '—'), ckEms(flight.gate || '—'), flight.gate ? '' : ' is-none'); },
      status: function () { return cell('status', ckWord('colStatus', context), at.status, ico('bell', moved), ckStack(flight.status), ckLongest(flight.status), tone + (flight.status.length > 1 ? ' is-pair' : ''), flight.status.length > 1 ? 0.42 : 0.7); }
    };
    return open(' is-cards', '--ck-tab:' + tab.toFixed(1) + ';--ck-orb:' + orb.toFixed(1) + ';--ck-lines:' + lines + ';') + laid.order.map(function (key) { return made[key](); }).join('') + '</div>';
  }

  // THE FLIGHTS AS BOXES (v24287): one box for each flight, in as many columns
  // and lines as leave every one large enough to be read from across the hall:
  // the flight and its time, the city, the gate and the status, in the colours
  // of the rows and their status colours (each box is a row of the list).
  const CK_BOX_GAP = 14, CK_BOX_PAD = 22, CK_BOX_LEAST = 34;
  function ckBoxes(list, many, module, context, box, open, group, shows) {
    const flights = list.slice(0, CHECKIN_FLIGHTS_MAX).map(function (row) { return ckFlight(row, context, many); });
    const gateWord = ckWord('gateWord', context);
    const widest = function (read, count) { return Math.max.apply(null, flights.slice(0, count).map(read)); };
    // how wide each line of a box is, in em of its type, and how many lines it has
    const who = function (f) { return 1.8 + Math.max(f.lettering ? 7.3 : 0, f.name ? Math.min(9, ckEms(f.name)) + 0.35 : 0) + ckEms(f.number); };
    const time = function (f) { return shows.time ? ckEms(f.time) + (f.half ? (ckEms(f.half) + 0.16) * 0.6 : 0) : 0; };
    const city = function (f) { return ckEms(f.city) + (f.iata ? ckEms(f.iata) + 0.95 : 0) + (f.sub ? (ckEms(f.sub) + 0.75) * 0.8 : 0); };
    const gate = function (f) { return shows.gate ? (shows.heads ? ckTogether(gateWord) * 0.6 + 0.3 : 0) + ckEms(f.gate || '—') : 0; };
    const said = function (f) { return shows.status ? ckLongest(f.status) * (f.status.length > 1 ? 0.6 : 0.92) : 0; };
    const lines = 1 + (shows.destination ? 1 : 0) + (shows.gate || shows.status ? 1 : 0);
    const ems = function (count) {
      return Math.max(widest(function (f) { return who(f) + (shows.time ? 1 + time(f) : 0); }, count), shows.destination ? widest(city, count) : 0,
        widest(function (f) { return gate(f) + (shows.gate && shows.status ? 1 : 0) + said(f); }, count));
    };
    // the most flights whose boxes are read from far; with none, the largest
    let best = null, largest = null;
    for (let count = flights.length; count >= 1 && !best; count -= 1) {
      let here = null;
      for (let across = 1; across <= count; across += 1) {
        const down = Math.ceil(count / across);
        const w = (box.w - CK_BOX_GAP * (across - 1)) / across - CK_BOX_PAD * 2, h = (box.h - CK_BOX_GAP * (down - 1)) / down - CK_BOX_PAD;
        const px = Math.floor(Math.min(84, w / ems(count), h / (lines * 1.3)));
        if (!here || px > here.px) here = { count: count, across: across, down: down, px: px };
      }
      if (here.px >= CK_BOX_LEAST) best = here;
      else if (!largest || here.px > largest.px) largest = here;
    }
    best = best || Object.assign(largest, { px: Math.max(20, largest.px) });
    const paint = ckPaint(context);
    const boxesHTML = flights.slice(0, best.count).map(function (flight, index) {
      const top = '<div class="ck-box-line"><span class="ck-who">' + ckWho(flight, group, ckLum(index % 2 ? paint.evenInk : paint.oddInk) < 120) + '</span>' +
        (shows.time ? '<span class="ck-time" data-field="time" data-fit' + group('time') + '>' + ckClockTime(flight) + '</span>' : '') + '</div>';
      const to = shows.destination ? '<div class="ck-box-line"><span class="ck-to" data-field="city" data-fit' + group('city') + '>' + ckPlace(flight, false) + '</span></div>' : '';
      const foot = shows.gate || shows.status ? '<div class="ck-box-line">' +
        (shows.gate ? '<span class="ck-gate' + (flight.gate ? '' : ' is-none') + '" data-field="gate" data-fit' + group('gate') + '>' + (shows.heads ? '<small class="ck-box-word">' + ckSide(gateWord) + '</small>' : '') + escapeHTML(flight.gate || '—') + '</span>' : '') +
        (shows.status ? '<span class="ck-status' + (flight.status.length > 1 ? ' is-pair' : '') + '" data-field="status" data-fit' + group('status') + '>' + ckStack(flight.status) + '</span>' : '') + '</div>' : '';
      return '<div class="ck-row ck-box' + (flight.state ? ' is-' + flight.state : '') + (index % 2 ? ' is-even' : '') + rowSceneClass(context, flight.raw) + '">' + top + to + foot + '</div>';
    }).join('');
    return open(' is-boxes' + (many ? ' is-all' : ''), '--ck-px:' + best.px + ';--ck-small:' + Math.max(24, best.px * 0.6).toFixed(1) + ';--ck-across:' + best.across + ';--ck-down:' + best.down + ';') + boxesHTML + '</div>';
  }

  // ── THE COUNTERS ────────────────────────────────────────────────────────
  // Each counter is a sign: its number first, then Open or Closed. An open one
  // is a raised card with a lit plate under it and a tick; a closed one is an
  // empty outline, its number dimmed, with a bar: told apart by the
  // words and the shape, not by the colour alone. They stand in as many lines
  // as makes the numbers largest with the words still read from far.
  // what the Studio asks where a part has nothing yet (studio-schema.js)
  function ckAsked(module) { return ckMade(module.type).ask || ''; }
  // ── A THING OF THE HEADER BY ITSELF (v24330) ─────────────────────────────
  // studio-schema.js HEAD_FACTS: in the letters of the header, in every language
  // of the screen, one beside the other or one under the other, whichever is
  // larger in its place. With no colour of its own it has that of the header where
  // it stands on one (inkOnHead, once it is drawn), and elsewhere one that is read.
  function ckHourNow(context, props) {
    return (props.clock24 === true && context.clock && context.clock.time24 ? context.clock.time24 : ckClock(context, ckLead(context))).replace(/\s+/g, '').toUpperCase();
  }
  // the header with nothing written on it that the middle of this part stands on
  function bareUnder(module, context) {
    const at = module.layout || {}, x = at.x + at.w / 2, y = at.y + at.h / 2;
    return (context.screenParts || []).find(function (part) {
      const box = part.layout || {};
      return part.type === 'airline-brand' && part.props && part.props.bare === true && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
    }) || null;
  }
  function headPieceContent(module, context) {
    const props = module.props || {}, shows = Schema.headShows(props), box = ckBox(module, context, 30, 8), canvas = Number((context.canvas || {}).width) || 1920;
    const at = function (px) { return 'font-size:' + (px / canvas * 100).toFixed(4) + 'cqw;'; };
    const far = context.direction === 'rtl', align = props.align || (far ? 'right' : 'left'), side = align === 'center' ? 'center' : (align === 'right') !== far ? 'flex-end' : 'flex-start';
    const under = underOf(module, context, true), plate = props.surface === 'glass' || props.surface === 'solid', head = plate || under.ground || under.picture ? null : bareUnder(module, context), ink = inkOf(module, context, safeColor(props.color, '#ffffff'), true);
    const open = function (kind, more, style) { return '<div class="ck-piece is-' + kind + (head && !(context.checkin && context.checkin.airline) ? ' on-airport' : '') + '"' + more + (head && !props.color ? ' data-ink-head' : '') + ' style="' + ckVars(context) + 'color:' + ink + ';justify-content:' + side + ';text-align:' + align + ';' + style + '">'; };
    // (a picture stands inside the line round it and the room of its ground)
    const room = boxOf(module, Object.assign({}, context, { screenShape: { width: canvas, height: Number((context.canvas || {}).height) || 1080 } })), px = canvas / 100;
    if (shows === 'sign') return open(shows, '', at(Math.min(room.h, room.w) * px)) + '<i class="ck-ico ck-ico-pass" aria-hidden="true"></i></div>';
    if (shows === 'airline') {
      const airline = context.checkin && context.checkin.airline;
      if (!airline || !airline.name) return standsHere(context, 'head-airline');
      // as on the header: its white lettering on a dark band of staff, else its own
      const paint = ckPaint(context), art = ckAirlineArt(airline, head ? !!paint.own && paint.bandInk === '#FFFFFF' : !darkInk(ink));
      // (its sign is never made narrower, and lettering beside it has some room too;
      // a name begins a little too large in any typeface, and is fitted)
      const name = / no-(art|letters)"/.test(art), sign = / class="ck-mark"/.test(art), ems = ckEms(airline.name), large = ckNameSize(ems);
      const em = Math.min(room.h * px / ckArtHigh(art, airline), room.w * px / ((sign ? 9.2 : 0) + (name ? Math.min(ems * 5.4 > 42 ? 20 : Infinity, ems * large * 0.85) : 8)));
      return open(shows, name ? ' data-fit data-fit-full data-fit-ems="' + large.toFixed(2) + '"' : '', at(em)) + art + '</div>';
    }
    const halves = shows === 'title' ? ckWord('checkinWord', context) : shows === 'counters' ? ckCountersSaid(props, context) : shows === 'date' ? ckDays(context) : [{ lang: ckLead(context), html: '<bdi dir="ltr">' + escapeHTML(ckHourNow(context, props)) + '</bdi>', text: ckHourNow(context, props) }];
    if (!halves.length) return standsHere(context, 'head-counters');
    const full = Schema.fillsFull(module.type, props), wanted = full ? Infinity : safeNumber(props.size, 1, Schema.lettersMost(), 3.2) / 100 * canvas;
    const beside = Math.min(wanted, box.h / 1.1, box.w / Math.max(1, ckTogether(halves))), over = Math.min(wanted, box.h / 1.1 / halves.length, box.w / Math.max(1, ckLongest(halves)));
    // (as staff chose, else the way in which it is larger)
    const stacked = halves.length > 1 && (props.halves === 'under' || props.halves !== 'side' && over > beside * 1.02);
    return open(shows, ' data-fit' + (full ? ' data-fit-full' : ''), at(full ? box.h / 1.1 / (stacked ? halves.length : 1) : wanted) + (props.weight ? 'font-weight:' + safeNumber(props.weight, 300, 900, 700) + ';' : '') + (props.uppercase === true ? 'text-transform:uppercase;letter-spacing:.04em;' : '')) +
      '<div dir="' + (context.direction === 'rtl' ? 'rtl' : 'ltr') + '">' + (stacked ? ckStack(halves) : ckSide(halves)) + '</div></div>';
  }
  // The ink of the header where a piece of it stands: that of its band, of the
  // bar under it or of its tab, as they are drawn (fitText, after every draw).
  function inkOnHead(root, view) {
    const pieces = root.querySelectorAll('[data-ink-head]');
    if (!pieces.length) return;
    const grounds = Array.prototype.slice.call(root.querySelectorAll('.ck-head.is-bare .ck-tab, .ck-head.is-bare .ck-datebar, .ck-head.is-bare .ck-band, .ck-head.is-bare'));
    Array.prototype.forEach.call(pieces, function (piece) {
      const at = piece.getBoundingClientRect(), x = (at.left + at.right) / 2, y = (at.top + at.bottom) / 2;
      const on = ['ck-tab', 'ck-datebar', 'ck-band', 'ck-head'].map(function (name) {
        return grounds.find(function (ground) { const box = ground.getBoundingClientRect(); return ground.classList.contains(name) && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom; });
      }).find(Boolean);
      if (on) piece.style.color = view.getComputedStyle(on).color;
    });
  }
  function counterStatusContent(module, context) {
    const props = module.props || {};
    if (!countersChosen(props)) {
      // the place of the strip, asked for in the Studio only
      return context.editing ? '<div class="ck-ask" data-operator' + (ckSquare(context) ? ' style="' + ckSquare(context) + '"' : '') + '>' + escapeHTML(ckAsked(module)) + '</div>' : '';
    }
    const range = counterRange(props);
    const closed = (Array.isArray(props.closedCounters) ? props.closedCounters : []).map(Number);
    const count = range.to - range.from + 1;
    const box = ckBox(module, context, 96, 28);
    const words = { open: ckWord('counterOpen', context), shut: ckWord('counterClosed', context) };
    const longest = Math.max(ckLongest(words.open), ckLongest(words.shut));
    const together = Math.max(ckTogether(words.open), ckTogether(words.shut));
    const digits = Math.max(ckEms(String(range.from)), ckEms(String(range.to)));
    const pair = Math.max(words.open.length, words.shut.length) > 1;
    const GAP = 14;
    let best = null;
    for (let lines = 1; lines <= Math.min(count, 4); lines += 1) {
      const per = Math.ceil(count / lines);
      const w = (box.w - GAP * (per - 1)) / per, h = (box.h - GAP * (lines - 1)) / lines;
      [['foot', 1], ['foot', 2], ['side', pair ? 2 : 1]].forEach(function (way) {
        if (way[1] === 2 && !pair) return;
        // the words: as large as the plate allows, 28 at least where they
        // stand in the width of a sign, 54 at most
        const plateW = way[0] === 'side' ? w * 0.5 : w;
        const ems = (way[1] === 2 ? longest : together) + 1.5;   // with the tick
        const tall = h * (way[0] === 'side' ? (way[1] === 2 ? 0.3 : 0.4) : way[1] === 2 ? 0.165 : 0.2);
        const word = Math.min(54, (plateW - 26) / ems, Math.max(28, tall));
        const plateH = word * (way[1] === 2 ? 2.5 : 1.62);
        const number = way[0] === 'side' ? Math.min(h * 0.8, (w * 0.5 - 30) / digits) : Math.min((h - plateH) * 1.06, (w - 56) / digits / 1.06);
        const score = number * (way[0] === 'side' ? 0.84 : 1) * Math.pow(Math.min(1, word / 44), word < 27.5 ? 4 : 1.2);
        if (!best || score > best.score * 1.04) best = { score: score, per: per, lines: lines, way: way[0], rows: way[1], word: word, number: number, plate: plateH };
      });
    }
    const cells = [];
    for (let number = range.from; number <= range.to; number += 1) {
      const shut = closed.indexOf(number) !== -1;
      const said = shut ? words.shut : words.open;
      cells.push('<div class="ck-counter ' + (shut ? 'is-closed' : 'is-open') + '"><b>' + number + '</b><small data-fit data-fit-group="' + escapeHTML(module.id + ':counters') + '"><i class="ck-sign" aria-hidden="true"></i><span class="ck-said">' +
        (best.rows === 2 ? ckStack(said) : ckSide(said)) + '</span></small></div>');
    }
    return '<div class="ck-counters is-' + best.way + (best.lines > 1 ? ' is-low' : '') + '" style="' + ckVars(context) + '--ck-number:' + ckEm(best.number) + ';--ck-said:' + ckEm(best.word) + ';--ck-plate-h:' + (best.way === 'side' ? 'auto' : (best.plate / best.word).toFixed(2) + 'em') +
      ';grid-template-columns:repeat(' + best.per + ',minmax(0,1fr))">' + cells.join('') + '</div>';
  }

  // ── A LINE OF WORDS at the foot, as the gate sign has one ────────────────
  // How many lines words take at a width, in ems: they break between words
  // (Japanese and Chinese anywhere). Infinity when one word is wider.
  function ckLinesOf(text, ems) {
    let lines = 1, line = '';
    for (const word of String(text || '').trim().split(/\s+/)) {
      const longer = line ? line + ' ' + word : word;
      if (ckEms(longer) <= ems) { line = longer; continue; }
      const wide = ckEms(word);
      if (line) lines += 1;
      if (wide > ems) {
        if (!/[\u3040-\u30ff\u3400-\u9fff]/.test(word)) return Infinity;
        lines += Math.ceil(wide / ems) - 1; line = '';
      } else line = word;
    }
    return lines;
  }
  // The size at which every half fits on as many lines as it needs.
  function ckWrapped(halves, box) {
    for (let size = 62; size >= 12; size -= 1) {
      const ems = (box.w - 10) / size - 1.9;
      const lines = halves.reduce(function (sum, half) { return sum + ckLinesOf(half.text, ems); }, 0);
      if ((lines * 1.16 + (halves.length - 1) * 0.2) * size <= box.h * 0.9) return size;
    }
    return 0;
  }
  function ckLine(halves, module, context, example) {
    const box = ckBox(module, context, 96, 8);
    const side = Math.min(box.h * 0.5, 62, (box.w - 90) / Math.max(1, ckTogether(halves)));
    const stack = Math.min(box.h * 0.36, 62, (box.w - 90) / Math.max(1, ckLongest(halves)));
    // a long message on one line was too small to read: on more lines, when that makes it bigger
    const wrapped = ckWrapped(halves, box), most = Math.max(side, stack), more = wrapped > most * 1.1;
    return '<div class="ck-line' + (more ? ' is-wrapped' : '') + (example ? ' ck-example' : '') + '" data-fit style="' + ckVars(context) + 'font-size:' + ckEm(more ? wrapped : most) + '"><span>' + (!more && (halves.length < 2 || side >= stack) ? ckSide(halves) : ckStack(halves)) + '</span></div>';
  }
  // A clock somebody adds: the same card, the time and the day in both
  // languages, as big as its place lets it be.
  function ckClockCard(module, context) {
    const props = module.props || {};
    const box = ckBox(module, context, 96, 12);
    const first = ckLead(context);
    const time = (props.clock24 === true && context.clock.time24 ? context.clock.time24 : ckClock(context, first)).replace(/\s+/g, '').toUpperCase();
    const days = props.showDate === false ? [] : ckDays(context);
    const wide = ckEms(time), day = 0.42, lines = days.length * day * 1.2, longest = ckLongest(days) * day;
    const most = props.size && !Schema.fillsFull('clock', props) ? safeNumber(props.size, 1, Schema.lettersMost(), 3.2) / 100 * (Number((context.canvas || {}).width) || 1920) : Infinity;
    // the day beside the time, or under it: whichever can be bigger
    const beside = Math.min(box.h * 0.82 / Math.max(1.05, lines), (box.w - 60) / (wide + (days.length ? 0.5 + longest : 0)));
    const under = Math.min(box.h * 0.86 / (1.05 + (days.length ? 0.1 + lines : 0)), (box.w - 60) / Math.max(wide, longest));
    return '<div class="ck-line ck-time' + (under > beside ? ' is-over' : '') + '" data-fit style="' + ckVars(context) + 'font-size:' + ckEm(Math.min(most, Math.max(beside, under))) + (props.color ? ';color:' + safeColor(props.color, '#ffffff') : '') + '">' +
      '<b dir="ltr">' + escapeHTML(time) + '</b>' + (days.length ? '<span class="ck-days">' + ckStack(days) + '</span>' : '') + '</div>';
  }
  function queueGuidanceContent(module, context) {
    const words = module.props && module.props.body ? ckTyped(module.props.body, context) : [];
    if (words.length) return ckLine(words, module, context);
    // a question, as the counters have: an example sentence read like the truth
    const ask = context.editing ? ckAsked(module) : '';
    return ask ? ckLine([{ lang: 'en', text: ask, html: escapeHTML(ask) }], module, context, true) : '';
  }

  // A line for the passengers. With nothing typed it greets: when check-in
  // opens is the rule of each airline, so staff type it.
  function passengerMessageContent(module, context) {
    const props = module.props || {};
    let title = props.title ? ckTyped(props.title, context) : [];
    let body = props.body ? ckTyped(props.body, context) : [];
    // a screen in other languages than its words, and the two lines have no
    // language together in what is shown: both in one they were both typed in
    if (title.length && body.length && !title.some(function (half) { return body.some(function (other) { return other.lang === half.lang; }); })) {
      const both = typedLangs(props.title).filter(function (lang) { return typedLangs(props.body).indexOf(lang) !== -1; });
      if (both.length) { const langs = spokenOf(both, [], context); title = ckTyped(props.title, context, langs); body = ckTyped(props.body, context, langs); }
    }
    const lines = title.length ? title : body.length ? [] : ckWord('greetBoard', context);
    const halves = lines.length && body.length
      ? lines.map(function (half) { const more = body.find(function (other) { return other.lang === half.lang; }); return more ? { lang: half.lang, text: half.text + ' · ' + more.text, html: half.html + ' · ' + more.html } : half; })
      : lines.length ? lines : body;
    return ckLine(halves, module, context);
  }

  function safeColor(value, fallback) {
    return /^#[0-9a-fA-F]{3,8}$/.test(String(value || '')) ? value : fallback;
  }

  // A picture address the server would keep (fids-proxy.js studioPicture):
  // the site's own files or the media library, never markup, a quote or a
  // pasted picture, so it is safe inside url() and src. A site path is one
  // slash: //host/x.png is another site's picture, as the server says.
  function safePicture(value) {
    const text = String(value || '');
    return text.length > 0 && text.length <= 400 && /^(\/(?!\/)|https:\/\/)[A-Za-z0-9._~%@&+\/:?=-]+$/.test(text) && text.indexOf('..') === -1;
  }

  function safeNumber(value, minimum, maximum, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(maximum, Math.max(minimum, number));
  }

  // letters farther from each other (v24332): a share of their size
  function spaced(props) { const airy = safeNumber(props.airy, 0, 0.3, 0); return airy > 0 ? 'letter-spacing:' + airy + 'em;' : ''; }

  // On a check-in screen the two languages stand together, one over the other,
  // as everything on it does (given: the block with its words in every language).
  // v24334 - words that move past: in every language of the screen, one after the
  // other, each line of them by itself. Where they are goes by the clock, so that
  // they run on when the screen is drawn anew, and alike on every TV.
  // Arabic passes the other way, its first word first: beside a language that is
  // read from the left it has half of the round for itself.
  const PACE = Object.freeze({ slow: 4, normal: 7, fast: 12 });   // hundredths of the width in a second
  // (on a computer set to show no movement they are words that stand still)
  function noMotion() { return !!page && typeof page.matchMedia === 'function' && page.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function movingWords(module, context, given, size, style) {
    const props = module.props, turns = Array.isArray(context.turns) && context.turns.length ? context.turns : Array.isArray(context.languages) && context.languages.length ? context.languages : [langOf(context)];
    const words = given && given.props && given.props.text !== undefined ? given.props.text : props.text, typed = typedLangs(words), langs = turns.filter(function (lang) { return !typed.length || typed.indexOf(lang) !== -1; });
    // (the language that comes next is, in each of them, the one after it on the line)
    const list = langs.length ? langs : typed.slice(0, 1), own = function (at) { return Object.assign({}, context, { direction: 'ltr' }, list.length > 1 ? { nextLanguage: list[(at + 1) % list.length].toUpperCase() } : {}); };
    const halves = (typed.length ? ckHalves(list.map(function (lang, at) { return ckTyped(words, own(at), [lang])[0]; }).filter(Boolean)) : ckTyped(words, own(0), list)).filter(function (half) { return half.text; });
    if (!halves.length) return '';
    const box = boxOf(module, context), high = Math.min(size, box.h / 1.15), lead = wayOf(halves[0].lang);
    ckFace = ckFaceWidth(context);
    // (about as long as they are: it only says how long one round takes)
    const ways = [lead, lead === 'rtl' ? 'ltr' : 'rtl'].map(function (way) {
      const its = halves.filter(function (half) { return wayOf(half.lang) === way; }), lines = [];
      its.forEach(function (half) { half.html.split(/\r?\n|<br\s*\/?>/).forEach(function (html) { if (html.trim()) lines.push('<bdi lang="' + half.lang + '" dir="' + way + '">' + html.trim() + '</bdi>'); }); });
      return { way: way, html: lines.join('<i class="fx-dot" aria-hidden="true"> · </i>'), long: high * (its.reduce(function (sum, half) { return sum + ckEms(props.uppercase === false ? half.text : half.text.toLocaleUpperCase(half.lang)) + (0.04 + safeNumber(props.airy, 0, 0.3, 0)) * half.text.length; }, 0) + 2 * lines.length) };
    }).filter(function (one) { return one.html; });
    // (each has as long as the longest of them, so that all go at one pace)
    const most = Math.max.apply(null, ways.map(function (one) { return one.long; })), two = ways.length > 1;
    const seconds = Math.max(6, (box.w + most) / PACE[Schema.movesOf('text', props)]) * ways.length, gone = (turnClock(context) / 1000) % seconds;
    // (from its own edge, whatever side the words were lined up to)
    return '<div class="fx-moves' + (two ? ' is-two' : '') + '" dir="' + lead + '" style="' + style.replace(/(?:^|;)(?:justify-content|text-align|direction):[^;]*(?=;)/g, '') + 'font-size:' + high.toFixed(3) + 'cqw;--round:' + seconds.toFixed(2) + 's;--gone:-' + gone.toFixed(2) + 's">' +
      ways.map(function (one) { return '<span' + (two ? ' dir="' + one.way + '" style="padding-inline-end:' + (most - one.long).toFixed(2) + 'cqw"' : '') + '>' + one.html + '</span>'; }).join('') + '</div>';
  }
  function textBlockContent(module, context, given) {
    const props = module.props;
    const desk = context.family === 'checkin';
    const both = desk && given && given.props && typedLangs(given.props.text).length ? ckTyped(given.props.text, context) : [];
    // in the letters of that screen, and from the side it is read from
    const right = props.align === 'right' || desk && !props.align && context.direction === 'rtl';
    // v24237 — never under 1cqw (19 px on a 1920 TV): 0.6, the smallest the
    // editor offered, was 11 px on the wall
    const full = Schema.fillsFull('text', props) ? fullSize(boxOf(module, context).h / 1.15) : '';
    const style = (desk || context.ownOnly || context.partFont ? 'font-family:' + escapeHTML(ckFont(context)) + ';' : '') + (desk ? 'direction:ltr;' : '') + 'font-size:' + (full || safeNumber(props.size, 1, Schema.lettersMost(), 2)) + 'cqw;' +
      'font-weight:' + safeNumber(props.weight, 300, 900, 700) + ';' +
      'color:' + inkOf(module, context, safeColor(props.color, '#ffffff')) + ';' +
      'justify-content:' + (props.align === 'center' ? 'center' : right ? 'flex-end' : 'flex-start') + ';' +
      'text-align:' + (props.align === 'center' ? 'center' : context.partFont === Schema.OLDER_LETTERS || !desk && props.reads ? right ? 'end' : 'start' : right ? 'right' : 'left') + ';' +
      (props.uppercase === false ? '' : 'text-transform:uppercase;letter-spacing:.04em;') + spaced(props);
    if (context.editing && saysPageAlone(module) && !listPageSaid(context)) return standsHere(context, 'list-page');
    if (Schema.movesOf('text', props) && props.text && !noMotion()) return movingWords(module, context, given, full ? Number(full) : safeNumber(props.size, 1, Schema.lettersMost(), 2), style);
    // the placeholder is for the editor only; a published screen shows nothing
    // the editor's hint for an empty block, never on a passenger screen — i18n-ok: operator
    const text = props.text || (context.editing ? 'Text block — edit me' : '');
    // (v24331: on a check-in screen its two languages side by side or one under the
    // other, as staff chose; on more lines than one these are of one length)
    const lay = desk && both.length && (props.halves === 'side' || props.halves === 'under') ? props.halves : '';
    const wraps = lay === 'under' && !full && both.some(function (half) { return ckLinesOf(half.text, boxOf(module, context).w / safeNumber(props.size, 1, Schema.lettersMost(), 2)) > 1; });
    const halves = lay ? '<div' + (context.direction === 'rtl' ? ' dir="rtl"' : '') + (wraps ? ' class="ck-wrapped"' : '') + '>' + (lay === 'side' ? ckSide(both) : ckStack(both)) + '</div>' : both.length > 1 ? '<div>' + ckStack(both) + '</div>' : '';
    // (v24331: the titles of a list that was taken apart are of one size, as they
    // were on it, while staff leave them so)
    const titles = !full && /^(.+)__(?:col[a-z]+|gateword)\d*$/.exec(module.id || '');
    const inOneSize = titles ? ' data-fit-group="' + escapeHTML(titles[1] + ':titles:' + safeNumber(props.size, 1, Schema.lettersMost(), 2)) + '"' : '';
    // (v24333: on any other screen where staff chose it)
    const way = Schema.bothOf('text', props, context.family), pair = way && given && given.props ? typedPair(given.props.text, context) : [];
    if (pair.length) { ckFace = ckFaceWidth(context); const lay = pairWay(way, pair, full ? Number(full) : safeNumber(props.size, 1, Schema.lettersMost(), 2), boxOf(module, context).w, { high: boxOf(module, context).h, caps: props.uppercase !== false, airy: (props.uppercase === false ? 0 : 0.04) + safeNumber(props.airy, 0, 0.3, 0), wraps: true }); return '<div class="fx-text" data-fit' + (full ? ' data-fit-full' : '') + inOneSize + ' style="' + style + 'direction:' + bothWay(context) + '"><div' + (lay === 'under' ? ' class="ck-wrapped"' : '') + '>' + pairHTML(pair, lay) + '</div></div>'; }
    return '<div class="fx-text" data-fit' + (full ? ' data-fit-full' : '') + inOneSize + ' style="' + style + (saysPageAlone(module) ? 'white-space:nowrap;' : '') + '">' + (halves ? halves : props.text ? typed(module, 'text', context) : resolveTokens(text, context)) + '</div>';
  }

  // what staff typed, in the two languages that stand together (ckTyped)
  function typedPair(value, context) { return typedLangs(value).length ? ckTyped(value, Object.assign({}, context, { languages: pairLangs(context) })) : []; }

  // ── THE FLIGHT OF A SCREEN, AND ITS PIECES (v24307) ─────────────────────
  // A flight-piece prints ONE fact of ONE flight, big: which fact is its
  // props.shows (studio-schema.js FLIGHT_FACTS). Every piece of a screen, its
  // ready parts and its rules speak of the same flight: the first row there
  // is, the next departure of the gate on a gate screen, the arrival of the
  // belt on a belt screen (Schema.flightSide, as firstRow above).
  // What a row of five words does not say rides on it out of sight
  // (row.facts, studio-data.js withFacts). A fact that is not known draws
  // nothing on a TV; the editor writes the name of the piece in its place.
  function flightOf(context, side) {
    const rows = context && context.rows && context.rows[side] || [];
    return rows[0] || null;
  }
  // the clock the flight is read at: the one of the flights where the page
  // has it (the brain's on a TV, ten past ten for the examples), else its own
  function flightClock(context) {
    return Number.isFinite(context.flightNowMs) ? context.flightNowMs : Number.isFinite(context.nowMs) ? context.nowMs : Date.now();
  }
  // THE MOMENT OF THE FLIGHT, by the rules of the gate boards (studio-flight.js
  // momentOf), and when its boarding begins. A row with no facts on it (an
  // older caller) has the moment its status says, and no boarding time.
  const MOMENT_OF_STATUS = Object.freeze({ stBoarding: 'boarding', stFinalCall: 'final', stGateClosed: 'closed', stDelayed: 'delayed', stCancelled: 'cancelled', stDiverted: '', stDeparted: '', stArrived: '', stLanded: '' });
  function momentOfRow(row, context) {
    const none = { name: 'none', sign: '', boardTs: 0, minutes: 0, late: false };
    if (!row) return none;
    const facts = row.facts;
    if (Flight && facts && facts.board) return Flight.momentOf(facts.board, {
      now: flightClock(context), iata: context.airport && context.airport.iata || '', arrivals: facts.arrivals || [], gate: context.family === 'gids', live: context.live === true
    });
    const said = ownValue(MOMENT_OF_STATUS, ownValue(STATUS_KEYS, row[4]));
    return Object.assign(none, { name: said === undefined ? 'waiting' : said });
  }
  // The moment a gate screen is in: 'none' with no flight, '' when it says
  // nothing (a flight that has left), else a name of studio-flight.js MOMENTS.
  function gateMoment(context) { return momentOfRow(flightOf(context, 'departures'), context).name; }

  // the minutes of the countdown, 0 where there is nothing to count: from 99
  // minutes before boarding to its first minute, and none while the aeroplane
  // for it comes in too late (momentOf late): the gate boards stop counting too
  const COUNT_MOST = 99;
  function minutesToBoard(moment, context) {
    if (!moment.boardTs || moment.late || ['waiting', 'countdown', 'delayed'].indexOf(moment.name) === -1) return 0;
    const left = Math.ceil((moment.boardTs - flightClock(context)) / 60000);
    return left > 0 && left <= COUNT_MOST ? left : 0;
  }
  function pieceZone(context) {
    const airport = context.airport || {};
    return Flight && Flight.zoneOf(airport.iata) || airport.timezone || '';
  }
  function pieceTime(ms, zone, context) { return ms && zone && Strings ? Strings.time(ms, langOf(context), zone) : ''; }

  // What a piece prints: { value, sub, old, unit, tint, label }, each a word
  // or a number, not yet markup; null for nothing.
  function weatherFact(reading, label, context) {
    const weather = reading || {};
    return { value: weather.temperature != null ? weather.temperature + '°' + (weather.unit || 'C') : '', weather: weather, sub: wxWord(weather, context), label: label };
  }
  function pieceFact(shows, side, context, here) {
    const large = function (name) { return context.asWritten ? name : name.toLocaleUpperCase(); };
    const row = flightOf(context, side), facts = row && row.facts || {}, board = facts.board || {}, arrivals = side === 'arrivals';
    const place = row && row[2] && row[2] !== '—' ? String(row[2]) : '';
    // (props.here: the weather of the airport itself, with no flight too)
    if (shows === 'weather' && here) return weatherFact(context.weather, TU('weather', context), context);
    // a gate and a belt say their own number with no flight there too
    if (shows === 'gate') return arrivals ? null : { value: context.gate || place, label: TU('gateWord', context) };
    if (shows === 'belt') return arrivals ? { value: context.belt || place, label: TU('colBelt', context) } : null;
    if (!row || Schema.flightFacts(side, context.family).indexOf(shows) === -1) return null;
    const written = String(row[1] == null ? '' : row[1]).replace(/\s*\([A-Z0-9]{3,4}\)$/, '').trim();
    const city = facts.city || (written !== '—' && !/^[A-Z0-9]{3,4}$/.test(written) ? written : '');
    const airline = airlineFromFlight(row[0]);
    const moment = ['status', 'boarding', 'countdown', 'time'].indexOf(shows) !== -1 ? momentOfRow(row, context) : null;
    switch (shows) {
      case 'logo': return { art: airlineArt(airline.code) };
      case 'airline': return { value: airline.name, label: TU('colAirline', context) };
      case 'flight': return { value: row[0] && row[0] !== '—' ? row[0] : '', label: TU('colFlight', context) };
      case 'city': {
        // the airport of a city that has several, as the lists write it
        const sub = page && ownValue(page.FIDS_SHARED_SUBLINE, facts.code);
        return { value: city, sub: city && typeof sub === 'string' && city.toLowerCase().indexOf(sub.toLowerCase()) === -1 ? sub : '', label: TU(arrivals ? 'colFrom' : 'colTo', context) };
      }
      // Boarding and Final call by the clock where the gate boards say them
      // by the clock, else the word of the row. After a final call by the
      // clock comes the word of the airport or nothing, never "Expected" again.
      case 'status': {
        if (moment.sign === 'over') return null;
        const key = moment.sign === 'final' ? 'stFinalCall' : moment.sign === 'boarding' ? 'stBoarding' : moment.sign === 'closed' ? 'stGateClosed' : '';
        return { value: key ? T(key, context) : row[4] && row[4] !== '—' ? statusText(row[4], context) : '', tint: key ? (moment.sign === 'closed' ? 'status-warn' : 'status-good') : statusClass(row[4]), label: TU('colStatus', context) };
      }
      // (off: the time it had holds no more, and there is no other: a flight
      // that is cancelled, or late with nobody knowing until when)
      case 'time': return { value: displayTime(board.upd || board.time || row[3], context).replace('—', ''), old: board.upd && board.time ? displayTime(board.time, context) : '', off: moment.name === 'cancelled' || moment.noTime === true, label: TU(arrivals ? 'appArrTime' : 'appDepTime', context) };
      case 'boarding': return { value: pieceTime(moment.boardTs, pieceZone(context), context), label: TU('pieceBoarding', context) };
      case 'countdown': {
        const minutes = minutesToBoard(moment, context);
        return { value: minutes ? String(minutes) : '', unit: T('pieceMin', context), label: T('pieceBoardsIn', context) };
      }
      case 'weather': {
        // the reading of the place this flight goes to, and of no other
        if (context.destinationWeatherOf !== undefined && context.destinationWeatherOf !== facts.code) return null;
        return weatherFact(context.destinationWeather !== undefined ? context.destinationWeather : context.weather, TU('weather', context) + (city ? ' · ' + large(city) : ''), context);
      }
      // the city stands over its time: a time alone does not say whose it is
      case 'localtime': return { value: city ? pieceTime(flightClock(context), Flight && Flight.zoneOf(facts.code), context) : '', label: large(city) };
      default: return null;
    }
  }
  // the pieces whose label is on until staff take it off
  const LABELLED = Object.freeze(['gate', 'belt', 'time', 'boarding', 'countdown', 'weather', 'localtime']);
  function pieceLabelled(props) { return typeof props.showLabel === 'boolean' ? props.showLabel : LABELLED.indexOf(props.shows) !== -1; }

  // On a pale screen a piece is in dark letters until staff give it a colour,
  // and the three colours of a status are darker (css is-on-pale), or neither
  // could be read. A picture behind it, or a ground of its own, is dark enough
  // for white ones.
  function paleScreen(canvas) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(canvas && !safePicture(canvas.backgroundImage) && canvas.background || '');
    return !!m && parseInt(m[1], 16) * 0.299 + parseInt(m[2], 16) * 0.587 + parseInt(m[3], 16) * 0.114 > 150;
  }
  function pieceInk(canvas, props) {
    const own = props && (props.surface === 'glass' || props.surface === 'solid' || props.surface === Schema.AIRLINE_COLOUR);
    return !own && paleScreen(canvas) ? '#0b2545' : '#ffffff';
  }

  // ── THE AIRLINE'S COLOUR (v24310) ───────────────────────────────────────
  // One more choice wherever staff choose the colour of a ground: the
  // background of the screen (canvas.backgroundFrom), a Colour box
  // (props.fillFrom), the ground behind a piece (props.surface) and the plate
  // behind the logo of the airline (props.plate), each 'airline'
  // (studio-schema.js AIRLINE_COLOUR). It follows the flight of the screen: the
  // dark of the airline on the boards, else its one colour (CK_COLOURS, held
  // equal to fids-core.js). With no flight, or an airline without a colour, the
  // design has the colour it has without this choice.
  function airlineColour(context) {
    if (!Schema.followsOneFlight(context.family)) return '';
    const row = flightOf(context, Schema.flightSide(context.family)), own = row ? ownValue(CK_COLOURS, airlineFromFlight(row[0]).code) : '';
    return own ? own.split(' ')[1] || own.split(' ')[0] : '';
  }
  // (v24334: and its bright one, for a Colour box and the circle of a sign)
  function airlineBright(context) {
    if (!Schema.followsOneFlight(context.family)) return '';
    const row = flightOf(context, Schema.flightSide(context.family)), code = row ? airlineFromFlight(row[0]).code : '';
    return code && ownValue(CK_COLOURS, code) ? ckCarrier(code).accent : '';
  }
  function canvasGround(canvas, colour) {
    return colour && canvas && canvas.backgroundFrom === Schema.AIRLINE_COLOUR ? Object.assign({}, canvas, { background: colour }) : canvas;
  }
  function brandBox(module, context) {
    if (module.type !== 'box' || !context || !Schema.wearsTheirs(module.props)) return '';
    return (module.props.fillFrom === Schema.AIRLINE_BRIGHT ? context.airlineBright : context.airlineGround) || '';
  }
  // (v24331: a box in the dress of the cards of a check-in screen. The two gold
  // cards have a dark colour only until their picture is there: this is the picture)
  const CARD_PALE = '#c49a66';
  function isDeskCard(module, context) { return module.type === 'box' && !!module.props && module.props.fillFrom === Schema.CARD_COLOUR && !!context && context.family === 'checkin'; }
  // WHAT A PART STANDS ON, where that is the colour of the airline: its own
  // ground, else the topmost thing under it that takes up most of its place,
  // else the background. '' for every other ground, whose colours staff see as
  // they choose them: there nothing changes.
  const DARK_GROUND = '#0c1b2d';
  // v24322 - WHAT STAFF PUT BEHIND A PART (Schema.behindOf): a colour or a picture
  // of their own. It is the ground of the part itself, under its words, so no
  // layer more is drawn. A clock on a check-in screen is a card with its own.
  // A picture that does not come leaves the dark ground, never words on nothing.
  const BEHIND_AT = Object.freeze({ nw: '0 0', n: '50% 0', ne: '100% 0', w: '0 50%', c: '50% 50%', e: '100% 50%', sw: '0 100%', s: '50% 100%', se: '100% 100%' });
  const BEHIND_DARK = '#06101f';
  function behindNow(module, context) {
    const its = Schema.behindOf(module.type, module.props);
    if (!its || module.type === 'clock' && context && context.family === 'checkin') return null;
    return its.picture && !safePicture(its.picture) ? module.type === 'box' ? null : { colour: DARK_GROUND } : its;
  }
  function behindCSS(its, under) {
    if (its.colour) return its.colour;
    const dark = darkOn(its.shade);
    return (its.shade ? 'linear-gradient(' + dark + ',' + dark + '),' : '') + 'url(&quot;' + escapeHTML(its.picture) + '&quot;) ' + BEHIND_AT[its.focus] + '/cover no-repeat ' + under;
  }
  function brandUnder(module, context) { return underOf(module, context).ground; }
  // (of a picture, its brightest: what is read on white is read on the rest. One
  // that is not dark has no colour to go by)
  function behindGround(set) { return set.colour || (set.shade >= Schema.BEHIND_WORDS ? ckMix('#ffffff', BEHIND_DARK, set.shade / 100) : ''); }
  // ground: that colour. staff: it is what staff put behind this part, or behind
  // the one under it. lost: it is a picture that is not dark, so nobody can say
  // what is read on it.
  // plain: whoever asks wants to know the colour of a plain Colour box too. A part
  // taken from a piece (v24323) always does: that box was its own ground.
  function flatFill(its) { const fill = safeColor(its.fill, '#f9c20b'), more = runsInto(its); return ckRgb(fill) && more && ckRgb(more) ? ckMix(fill, more, 0.5) : ckRgb(fill) && fill.toLowerCase() !== DARK_GROUND ? fill : ''; }
  // v24331 - what a thing of What to do now, of the steps or of the plane stands on
  // where that had the half dark ground: the see-through box it became. It is read
  // there as the whole was.
  // (v24331: a part whose words were put in the language of the screen is a copy
  // of itself: its place among the others goes by its name)
  function standsAs(parts, module) {
    const place = parts.indexOf(module);
    return place !== -1 || !module.id ? place : parts.findIndex(function (other) { return other.id === module.id; });
  }
  function veilUnder(module, context) {
    const props = module.props || {}, at = module.layout;
    if (!at || !(module.type === 'box' && props.joins) && (module.type !== 'flight-piece' || !(Schema.ofAPart(props) || module.wasPart) || props.surface)) return null;
    const x = at.x + at.w / 2, y = at.y + at.h / 2, parts = context.screenParts || [];
    return parts.slice(0, Math.max(0, standsAs(parts, module))).reverse().find(function (other) { const its = other.layout; return isCard(other) && !!other.section && other.section === module.section && /^#0c1b2d[0-9a-f]{2}$/i.test(other.props.fill || '') && x > its.x && x < its.x + its.w && y > its.y && y < its.y + its.h; }) || null;
  }
  function underOf(module, context, plain) {
    const brand = context.airlineGround || '', props = module.props || {}, set = module.type === 'box' ? null : behindNow(module, context), none = { ground: '' };
    if (set) return { ground: behindGround(set), staff: true, picture: !!set.picture };
    const veil = veilUnder(module, context), own = veil ? 'glass' : module.type === 'flight-piece' && props.shows === 'logo' ? props.plate : props.surface;
    if (own === Schema.AIRLINE_COLOUR) return { ground: brand };
    if (own === 'solid' || own === 'white' || own === 'dark') return none;
    const screen = context.screenGround || {}, back = screen.backgroundFrom === Schema.AIRLINE_COLOUR && !safePicture(screen.backgroundImage) ? brand : '';
    const parts = context.screenParts || [], place = standsAs(parts, module), at = module.layout;
    let ground = back, staff = false, picture = false;
    for (let index = place - 1; at && index >= 0; index -= 1) {
      const other = parts[index], over = other.layout, its = other.props || {};
      if (!over || other === veil || ['box', 'image', 'city-photo', 'earth-map', 'sign'].indexOf(other.type) === -1 && !takesSurface(other.type)) continue;
      const wide = Math.min(at.x + at.w, over.x + over.w) - Math.max(at.x, over.x), high = Math.min(at.y + at.h, over.y + over.h) - Math.max(at.y, over.y);
      if (!(wide > 0 && high > 0 && wide * high >= 0.6 * at.w * at.h)) continue;
      // (v24334: the circle of a sign, with a sign or a piece of the flight on it)
      if (other.type === 'sign') {
        const disc = signDisc(other, context);
        if (!disc) continue;
        return plain || Schema.wearsTheirs(its) || Schema.ofAPart(props) || module.wasPart ? { ground: disc.ground, staff: true, ink: disc.ink } : none;
      }
      const colour = Schema.isBand(other.type, its) && !behindNow(other, context) ? airportUnder(other, at, context) : brandBox(other, context), clear = safeNumber(its.opacity, 5, 100, 100) / 100;
      const theirs = behindNow(other, context);
      if (theirs) {
        if (other.type === 'box' && clear < 0.5 || !isDrawn(other, context)) continue;
        ground = behindGround(theirs); staff = true; picture = !!theirs.picture;
        // (the clear ground is dark enough on any picture)
        if (!ground) return own === 'glass' ? { ground: ckMix('#ffffff', DARK_GROUND, 0.55), staff: true, picture: true } : { ground: '', lost: true };
        if (other.type === 'box') ground = ckMix(back || (ckRgb(screen.background) ? screen.background : '#061326'), ground, clear);
        break;
      }
      if (isDeskCard(other, context)) { const paint = ckPaint(context); return { ground: !ckRgb(paint.base) ? '' : darkInk(paint.ink) && darkInk(paint.base) ? CARD_PALE : paint.base, staff: true, ink: paint.ink }; }
      if (colour) { ground = ckMix(back || (ckRgb(screen.background) ? screen.background : '#061326'), colour, clear); break; }
      // (what lets most of it through is no ground, nor a word with none of its own)
      if (clear < 0.5 || takesSurface(other.type) && !its.surface) continue;
      const flat = other.type === 'box' && (plain || Schema.ofAPart(props) || module.wasPart) ? flatFill(its) : '';
      if (flat) { ground = ckMix(back || (ckRgb(screen.background) ? screen.background : '#061326'), flat, clear); staff = true; break; }
      // (a name on a picture is the white one, as its words are)
      if (plain && (other.type === 'image' || other.type === 'city-photo')) return { ground: '', picture: true };
      if (!brand) return none;
      // (the Earth is dark by itself: no dark words of a pale airline on it)
      if (other.type === 'earth-map') { ground = DARK_GROUND; break; }
      ground = its.surface === Schema.AIRLINE_COLOUR ? brand : '';
      break;
    }
    return { ground: ground && own === 'glass' ? ckMix(ground, DARK_GROUND, 0.55) : ground, staff: staff, picture: picture };
  }
  // Words there are in the colour staff gave them where that is read on it (4.5
  // to 1, the rule for ordinary words), else in white or in the dark of the
  // Studio, whichever is; for the few grounds between the two, black.
  function inkOn(ground, wanted) {
    if (ckRgb(wanted) && ckContrast(wanted, ground) >= 4.5) return wanted;
    const ink = ['#ffffff', '#0b2545'].find(function (one) { return ckContrast(one, ground) >= 4.5; });
    return ink || (ckContrast('#ffffff', ground) >= ckContrast('#000000', ground) ? '#ffffff' : '#000000');
  }
  function inkOf(module, context, wanted, plain) {
    const under = underOf(module, context, plain), ground = under.ground;
    if (plain && under.picture && !ground) return '#ffffff';
    // (on a card of a check-in screen: theirs where it is read, else that of the
    // cards, which goes along with the airline)
    if (under.ink) return ckRgb(wanted) && ground && ckContrast(wanted, ground) >= 3 ? wanted : under.ink;
    // on a ground staff chose, the letters of a screen are large: the colour they
    // gave them holds from 3 to 1 on. On a picture the words are light ones.
    if (ground && under.staff) return ckRgb(wanted) && ckContrast(wanted, ground) >= 3 && !(under.picture && ckRel(wanted) < ckRel(ground)) ? wanted : inkOn(ground, wanted);
    return ground ? inkOn(ground, wanted) : wanted;
  }
  function darkInk(ink) { return !!ckRgb(ink) && ckRel(ink) < 0.18; }
  // the colour of a status: the light one or the dark one, whichever is read
  // there, else that of the words
  const TINTS = Object.freeze({ 'status-good': ['#39d98f', '#0f7a45'], 'status-warn': ['#f9c20b', '#8a5a00'], 'status-bad': ['#ff6b6e', '#b3202a'] });
  function tintOn(name, ground, ink) {
    return (ownValue(TINTS, name) || []).find(function (one) { return ckContrast(one, ground) >= 4.5; }) || ink;
  }
  // The clear ground on a pale screen is a grey: white words are read on it, the
  // three colours of a status are not. Its colour there, '' elsewhere.
  function paleGlass(module, context) {
    const props = module.props || {}, screen = context.screenGround || {};
    return (props.surface === 'glass' || !!veilUnder(module, context)) && paleScreen(screen) && ckRgb(screen.background) ? ckMix(screen.background, DARK_GROUND, 0.55) : '';
  }
  // a list of flights has pale words of its own: on a colour they are lost on,
  // it takes the dark ground
  function listGround(module, context) {
    const under = underOf(module, context), ground = under.staff ? '' : under.ground;
    return ground && ckContrast('#9db4cf', ground) < 4.5 ? ' mod-surface-solid' : '';
  }
  // THE LOGO OF AN AIRLINE ON ITS OWN COLOUR: its white lettering, as at the
  // gate, with its sign beside it, or over it in a box that is not wide; the
  // dark lettering on a light colour, but for the airlines whose lettering has
  // that colour itself (WHITE_ON_OWN). An airline without lettering keeps the
  // square of the lists.
  function letteringOf(module, context) {
    const usual = underOf(module, context), ground = usual.staff ? '' : usual.ground, row = flightOf(context, Schema.flightSide(context.family, module.props));
    // v24329 - its name in place of its square (props.logoAs), on any ground: in
    // the cut that is read there; or its square on its own colour too
    if (module.props.logoAs === 'sign') return null;
    // (a name has no colour of its own to choose: a box of one colour under it is
    // what it stands on, and on a picture it is the white one)
    const named = module.props.logoAs === 'name', under = named ? underOf(module, context, true) : usual, plate = named && !usual.staff ? plateOf(module.props) : '', screen = context.screenGround || {};
    const there = ground || !named ? ground : plate ? plate === 'white' ? '#ffffff' : DARK_GROUND : under.picture ? DARK_GROUND : under.ground || (ckRgb(screen.background) && !safePicture(screen.backgroundImage) ? screen.background : DARK_GROUND);
    if (!there || !row || !page) return null;
    const airline = airlineFromFlight(row[0]), word = wordmarkOf(airline.code), dark = (there !== context.airlineGround || WHITE_ON_OWN.split(' ').indexOf(airline.code) === -1) && darkInk(inkOn(there, '#ffffff'));
    const letters = Array.isArray(word) && typeof word[dark ? 0 : 1] === 'string' ? word[dark ? 0 : 1] : '';
    return letters ? { airline: airline, letters: letters, ground: ground, named: named } : null;
  }
  function airlineLettering(module, context, align) {
    const its = letteringOf(module, context);
    if (!its) return '';
    const airline = its.airline, letters = its.letters, ground = its.ground, set = behindNow(module, context);
    const sign = CK_LETTERING_ALONE.split(' ').indexOf(airline.code) === -1 || Object.keys(wornBy(airline.code)).length ? emblemOf(airline.code) : '';
    const room = boxOf(module, context), wide = room.w > room.h * 2.2;
    const given = wornBy(airline.code), cut = Schema.KIT.cuts.slice(1).find(function (one) { return letters === given[one]; }) || '';
    const img = function (name, src, alt, which) { return '<img class="' + name + '" src="' + escapeHTML(src) + '" alt="' + escapeHTML(alt) + '"' + orOurs(airline.code, which) + '>'; };
    const own = module.props.plate === Schema.AIRLINE_COLOUR && ground, plate = own ? ' has-plate' : its.named ? plateClass(module.props, set) : '';
    return '<div class="fx-piece-logo fx-piece-lettering' + plate + (set && credited(set.picture) ? ' has-credit' : '') + (wide ? '' : ' is-stacked') + (sign ? '' : ' is-alone') + '" dir="ltr" style="' + (own ? 'background:' + ground + ';' : its.named ? plateStyle(set) : '') + '--to:' + ({ left: 'flex-start', center: 'center', right: 'flex-end' })[align] + '">' +
      '<span>' + (typeof sign === 'string' && sign ? img('is-sign', sign, '', 'square') : '') + img('is-letters', letters, airline.name, cut) + '</span></div>';
  }

  // THE ROOM IN A BOX, in hundredths of the width of the picture (the cqw of its
  // letters): what a part that fills its box works out its sizes from. With a
  // ground behind it there is room round the words, the same on all sides.
  function boxOf(module, context) {
    const at = module.layout || {}, shape = context.screenShape || {}, ratio = (Number(shape.height) || 1080) / (Number(shape.width) || 1920);
    const wide = Number(at.w) || 40, high = (Number(at.h) || 30) * ratio * (context.roomShare || 1);
    const ground = onGround(module, context), pad = groundRoom(ground, wide, high);
    // (1.2 of the sides is the ground's own, css .canvas-module.mod-surface-*; and
    // the room inside a line round the part is part of this room)
    const ring = lineOf(module, context), own = Math.max(ground ? 1.2 : 0, ring.side), within = Math.max(0, pad - ring.top);
    const side = ground ? Math.max(own, pad) - own : 0, set = behindNow(module, context);
    // (the name of who took the photo has a line of its own, css .has-credit)
    const line = set && credited(set.picture) ? creditRoom(module, context) : 0;
    return { w: Math.max(2, wide - 2 * own - 2 * side), h: Math.max(1, high - line - 2 * (ring.top + within)), pad: within, side: side };
  }
  // (and with a frame it stands clear of the line and of the corner: as much more)
  function creditIn(module, context) {
    const its = Schema.frameOf(module.type, module.props) || {}, round = Schema.FRAME.rounded.indexOf(module.type) !== -1 ? safeNumber((module.props || {}).radius, 0, 20, 0) : its.round;
    return Object.keys(its).length ? Math.round((lineOf(module, context).line + 0.3 * (round || 0)) * 100) / 100 : 0;
  }
  function creditMore(module, context) { return Math.max(0, Math.round((creditIn(module, context) - lineOf(module, context).top) * 100) / 100); }
  function creditRoom(module, context) { return 3000 / (Number((context.screenShape || {}).width) || 1920) + creditMore(module, context); }
  // v24325 - THE LINE ROUND A PART: how thick it is, and the room words and logos
  // have inside it (studio-schema.js frameOf). It is never so thick for its part
  // that words are hidden: a final call is read whatever line staff put round it.
  // Those that fill their place, or have room of their own inside (the cards of
  // the steps of check-in), have it over them; the list of later flights is words.
  const LINED_OVER = ['box', 'image', 'city-photo', 'earth-map', 'advertisement', 'flight-table', 'claim-table', 'checkin-steps'];
  function linedOver(module, context) { return LINED_OVER.indexOf(module.type) !== -1 && !(module.type === 'flight-table' && onlyLater(module.props, context)); }
  // (what is behind a logo is its own, css .has-plate, with room round the logo.
  // The colour of its airline is there only where the lettering is drawn on it)
  function plated(module, context) {
    const props = module.props || {};
    if (module.type !== 'logo' && !(module.type === 'flight-piece' && props.shows === 'logo')) return false;
    if (behindNow(module, context)) return true;
    return !!props.plate && props.plate !== 'none' && (module.type === 'logo' || props.plate !== Schema.AIRLINE_COLOUR || !!letteringOf(module, context));
  }
  function onGround(module, context) { return !!(module.props && module.props.surface) || !!behindNow(module, context); }
  function groundRoom(ground, wide, high) { return ground ? Math.min(2, 0.09 * Math.min(wide, high) + 0.4) : 0; }
  // The height in which what a part says can still be read, where it works out its
  // letters from its box: in a low one the line gives way, and not the words.
  function leastRoom(module, context) {
    const props = module.props || {};
    if (module.type !== 'flight-piece') return 0;
    if (isGatePiece(props, context)) return 3.2;
    return props.fitBox === true ? 1.35 * (1 + (pieceLabelled(props) ? 1 : 0) + (props.shows === 'weather' ? 1 : 0)) : 0;
  }
  function lineOf(module, context) {
    const its = Schema.frameOf(module.type, module.props) || {}, over = linedOver(module, context) || plated(module, context), two = function (number) { return Math.round(number * 100) / 100; };
    if (!its.line || thinBox(module)) return { line: 0, top: 0, side: 0 };
    const at = module.layout || {}, shape = context.screenShape || {}, wide = Number(at.w) || 40, high = (Number(at.h) || 30) * (Number(shape.height) || 1080) / (Number(shape.width) || 1920) * (context.roomShare || 1);
    const least = over ? 0 : leastRoom(module, context), spare = least ? Math.max(0.1, groundRoom(onGround(module, context), wide, high), (high - least) / 2) : Infinity;
    const line = Math.min(its.line, Math.max(0.05, two(Math.min(wide, high) * (over ? 0.25 : 0.12))), Math.max(0.1, two(spare * 0.7)));
    return { line: line, top: over ? 0 : two(line + Math.min(line * 0.5, high * 0.025, spare - line)), side: over ? 0 : Math.max(1.2, two(line * 1.8)) };
  }

  // ── WHAT ONLY A GATE SHOWS (v24310, studio-schema.js GATE_FACTS) ─────────
  // Three pieces that say more than one fact of the flight, and the list of the
  // flights after it. Each works out the size of its words from its box, so
  // there is no size to choose; fitText holds what is still too long.
  function isGatePiece(props, context) { return !!props && context.family === 'gids' && Schema.GATE_FACTS.indexOf(props.shows) !== -1; }
  function onlyLater(props, context) { return !!props && props.later === true && !!context && context.family === 'gids'; }
  function standsHere(context, name) {
    // where it stands, in the editor alone (its names for the pieces)
    const place = context.editing && context.pieceNames && ownValue(context.pieceNames, name);
    return place ? '<div class="fx-piece-none" data-fit data-fit-floor="0.2"><span>' + escapeHTML(place) + '</span></div>' : '';
  }
  // the inks of one of them: its words, and the colours of a status on its ground
  function gateInks(module, context) {
    const under = brandUnder(module, context), usual = veilUnder(module, context) ? '#ffffff' : pieceInk(context.screenGround, module.props), glass = under ? '' : paleGlass(module, context);
    const ink = under ? inkOf(module, context, safeColor(module.props.color, '#ffffff')) : safeColor(module.props.color, usual), pale = under || Schema.ofAPart(module.props) || module.wasPart ? darkInk(ink) : usual !== '#ffffff';
    return { ink: ink, pale: pale, brand: !!under, tint: function (name) { return under || glass ? tintOn(name, under || glass, ink) : (ownValue(TINTS, name) || [ink, ink])[pale ? 1 : 0]; } };
  }
  function gateFrame(module, context, name, inks, room, more, inner) {
    return '<div class="fx-facts ' + name + (inks.pale ? ' is-on-pale' : '') + (inks.brand ? ' is-on-brand' : '') + '" lang="' + langOf(context) + '" dir="' + (context.direction === 'rtl' ? 'rtl' : 'ltr') + '" style="font-family:' + escapeHTML(ckFont(context)) + ';color:' + inks.ink + ';padding:' + room.pad.toFixed(2) + 'cqw ' + room.side.toFixed(2) + 'cqw;' + more + '">' + inner + '</div>';
  }
  // a symbol of the boards, in the colour of the words (logos/icons)
  function symbolHTML(name, more) { return '<i class="fx-symbol" aria-hidden="true" style="--symbol:url(/logos/icons/' + name + '.svg)' + (more ? ';' + more : '') + '"></i>'; }
  function bdi(word) { return '<bdi>' + escapeHTML(word) + '</bdi>'; }

  // the arrival that brings the aeroplane of the flight, where the lists say it
  function inboundOf(row) {
    const facts = row && row.facts;
    return Aircraft && facts && facts.board ? Aircraft.inboundFor(facts.board, facts.arrivals, facts.departures) : null;
  }
  // the time and the word of that arrival, as the steps say them, and its number
  // written as the one of the flight is (PD 2293 beside PD 2370)
  function inboundSaid(inbound, step, context) {
    const row = flightOf(context, 'departures'), spaced = !!row && /\s/.test(row[0]);
    if (!inbound) return { flight: row ? row[0] : '', time: displayTime('10:10', context), word: '', tint: 'status-good' };
    const word = step.arrived ? (/^landed$/.test(inbound.status) ? 'stLanded' : 'stArrived') : inbound.status === 'delayed' ? 'stDelayed' : inbound.status === 'ontime' ? 'stOnTime' : '';
    return { flight: spaced ? String(inbound.flight || '').replace(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])(?=\d)/, '$1 ') : inbound.flight, time: pieceTime(step.ts, pieceZone(context), context), word: word ? T(word, context) : '', tint: word === 'stDelayed' ? 'status-warn' : 'status-good' };
  }
  function stepsNow(row, context) {
    const facts = row && row.facts, inbound = inboundOf(row);
    if (!Flight || !facts || !facts.board) return { list: [], inbound: null };
    const list = Flight.stepsOf(facts.board, momentOfRow(row, context), { now: flightClock(context), iata: context.airport && context.airport.iata || '', inbound: inbound });
    return { inbound: inbound, list: context.forPieces ? everyStep(list) : list };
  }
  // v24331 - taken apart, the steps are parts of their own: one for each that a
  // flight can have, also where the example has it not (few airports say when it
  // lands). The time is there to be measured, and is read by nobody.
  function everyStep(list) {
    return Schema.FLIGHT_STEPS.map(function (id) { return list.find(function (one) { return one.id === id; }) || { id: id, is: 'next', ts: 0, old: 0, hhmm: id === 'arrival' ? '10:10' : '', arrived: false, said: '' }; });
  }
  // v24331 - THE STEPS THAT THE FLIGHT HAS SHARE THE ROOM of all of them, as they do
  // in the part they came from, while staff leave them in one even row or column.
  // The line that leaves a step goes to the next one that is there.
  function stepsShare(parts, context) {
    const groups = {}, out = new Map();
    parts.forEach(function (part) {
      const its = part.type === 'flight-piece' && Schema.stepOf(part.props) && Schema.readsOf(part), only = Schema.pieceOnly(part.props);
      if (its && part.enabled !== false && part.layout && (!only || only === 'light')) (groups[its.group] = groups[its.group] || {})[part.props.step] = part;
    });
    const has = Object.keys(groups).length ? stepsNow(flightOf(context, 'departures'), context).list.map(function (step) { return step.id; }) : [];
    Object.keys(groups).forEach(function (group) {
      const all = Schema.FLIGHT_STEPS.filter(function (id) { return groups[group][id]; }), there = all.filter(function (id) { return has.indexOf(id) !== -1; });
      if (all.length < 2 || !there.length || there.length === all.length) return;
      const near = function (a, b) { return Math.abs(a - b) < 0.06; }, alike = function (a, b) { return near(a.w, b.w) && near(a.h, b.h); };
      const holds = function (place, at) { const x = at.x + at.w / 2, y = at.y + at.h / 2; return x > place.x && x < place.x + place.w && y > place.y && y < place.y + place.h; };
      // (a step that staff gave a ground and took apart once more stands on that)
      const stand = all.map(function (id) { return groups[group][id].layout; }), most = stand.slice().sort(function (a, b) { const count = function (one) { return stand.filter(function (other) { return alike(one, other); }).length; }; return count(b) - count(a); })[0];
      const grounds = {}, spots = {};
      all.forEach(function (id, index) {
        const box = alike(stand[index], most) ? null : parts.find(function (part) { const its = Schema.readsOf(part); return part.type === 'box' && !part.props.joins && !!its && its.group === group && alike(part.layout, most) && holds(part.layout, stand[index]); });
        if (box) grounds[id] = box;
        spots[id] = box ? box.layout : stand[index];
      });
      const places = all.map(function (id) { return spots[id]; }), first = places[0], next = places[1];
      const across = near(next.y, first.y), from = across ? 'x' : 'y', size = across ? 'w' : 'h', back = next[from] < first[from] ? -1 : 1;
      if (!places.every(function (at, index) { return near(at.w, first.w) && near(at.h, first.h) && near(at[across ? 'y' : 'x'], first[across ? 'y' : 'x']) && near(at[from], first[from] + back * index * first[size]); })) return;
      // (one under the other they are never higher than 0.3 of their width, as in stepsContent)
      const long = first[size] * all.length, start = Math.min(first[from], places[all.length - 1][from]), high = across ? 0 : 0.3 * first.w * context.canvas.width / context.canvas.height;
      const each = across ? long / there.length : Math.max(first.h, Math.min(long / there.length, high)), head = start + (long - each * there.length) / 2, grows = each - first[size];
      // (what staff put on one of the steps, or behind it, goes along with it. On
      // one that this flight has not: then nothing moves)
      const onStep = function (part) { const its = Schema.readsOf(part), at = part.layout; return !at || its && its.group === group && Schema.stepOf(part.props) || part.type === 'box' && part.props.joins || at.w > 1.3 * first.w || at.h > 1.3 * first.h ? '' : all.find(function (id) { return holds(spots[id], at); }) || ''; };
      const isGround = function (part) { return all.some(function (id) { return grounds[id] === part; }); };
      if (parts.some(function (part) { const id = onStep(part); return id && there.indexOf(id) === -1 && !isGround(part); })) return;
      const middle = function (id) { return spots[id][from] + first[size] / 2; }, now = function (id) { const index = there.indexOf(id); return head + (back === 1 ? index + 0.5 : there.length - index - 0.5) * each; };
      const put = function (part, place, props) { out.set(part, Object.assign({}, part, { layout: Object.assign({}, part.layout, place) }, props ? { props: Object.assign({}, part.props, props) } : null)); };
      parts.forEach(function (part) {
        const its = Schema.readsOf(part), id = Schema.stepOf(part.props), only = Schema.pieceOnly(part.props), at = part.layout, on = onStep(part);
        if (on) {
          const place = {}, wider = at[size] >= 0.8 * first[size] ? grows : 0;
          if (there.indexOf(on) === -1) { out.set(part, null); return; }
          place[from] = at[from] + now(on) - middle(on) - wider / 2; place[size] = at[size] + wider;
          put(part, place); return;
        }
        if (!its || its.group !== group || !at) return;
        if (id && there.indexOf(id) !== -1) {
          // (its sign and, one under the other, its words only move along)
          const wider = !only || only === 'light' || across && only !== 'icon' ? grows : 0, place = {};
          place[from] = at[from] + now(id) - middle(id) - wider / 2; place[size] = at[size] + wider;
          put(part, place);
        } else if (part.type === 'box' && part.props.joins) {
          const pair = part.props.joins.split(' '), to = there[there.indexOf(pair[0]) + 1];
          if (there.indexOf(pair[0]) === -1 || !to || !groups[group][pair[1]]) return;
          const turn = middle(pair[0]) < middle(pair[1]), low = turn ? pair[0] : pair[1], far = turn ? pair[1] : pair[0], line = {};
          line[from] = now(turn ? pair[0] : to) + at[from] - middle(low); line[size] = now(turn ? to : pair[0]) - (middle(far) - at[from] - at[size]) - line[from];
          if (line[size] > 0.1) put(part, line, { joins: pair[0] + ' ' + to });
        }
      });
    });
    return out.size ? parts.map(function (part) { return out.has(part) ? out.get(part) : part; }).filter(Boolean) : parts;
  }

  // ── STEPS OF THE FLIGHT ─────────────────────────────────────────────────
  // The way of the flight, one step under the other or, in a very wide box,
  // side by side (studio-flight.js stepsOf: which steps there are, when, and
  // which one it is at). A thin line joins the symbols; the step it is at has
  // a light ground, and those behind it are quieter.
  const STEP_SYMBOL = Object.freeze({ aircraft: 'plane', boarding: 'boarding-pass', closes: 'timer', departure: 'takeoff', arrival: 'landing' });
  function stepWords(step, inbound, row, context) {
    const beside = (context.screenParts || []).some(function (part) { return part.type === 'flight-piece' && part.props.shows === 'todo' && ['icon', 'under'].indexOf(Schema.pieceOnly(part.props)) === -1; });
    const zone = pieceZone(context), time = pieceTime(step.ts, zone, context), said = function (key) { return T(key, context); };
    switch (step.id) {
      case 'aircraft': {
        const its = inboundSaid(inbound, step, context);
        return { name: said('pieceAircraft'), sub: [its.flight, inbound && inbound.city].filter(Boolean).join(' · '), time: its.time, word: its.word, tint: its.tint };
      }
      // (what has begun is said, and has no time: its hour is past. Beside What
      // to do now, which says it in large letters, the step keeps its own name)
      case 'boarding': return step.said ? { name: said(beside ? 'pieceBoarding' : step.said === 'final' ? 'stFinalCall' : 'boardNow'), time: '', nameTint: 'status-good' } : { name: said('pieceBoarding'), time: time };
      case 'closes': {
        if (step.said) return { name: said('stGateClosed'), time: '', nameTint: 'status-warn' };
        // (the band of the gate boards, "Gate closes {TIME}", its time beside it)
        return { name: said((ownValue(Flight.GATE_CLOSE_WORDS, step.kind) || { band: 'closeAtGate' }).band).replace('{TIME}', '').trim(), time: time };
      }
      case 'departure': {
        const word = ({ cancelled: 'stCancelled', delayed: 'stDelayed', departed: 'stDeparted' })[step.said] || (step.old ? 'stDelayed' : '');
        // a new time that is earlier is not a delay
        const late = word === 'stDelayed' && step.old && step.ts < step.old ? 'appStEarly' : word, none = step.said === 'delayed' || step.said === 'cancelled';
        // (the time that holds no more is struck. What to do now beside it says
        // in large letters that the flight is late, or cancelled: once is enough)
        const board = row.facts && row.facts.board || {}, was = none && !time ? displayTime(board.time || row[3], context).replace('—', '') : time;
        return { name: said('appDepTime'), time: was, off: none, old: step.old ? pieceTime(step.old, zone, context) : '', word: late && !(beside && was && (none || late === 'stDelayed')) ? said(late) : '', tint: step.said === 'cancelled' ? 'status-bad' : late === 'stDelayed' ? 'status-warn' : 'status-good' };
      }
      // the clock of the place it lands at, so that place is named
      default: return { name: said('appArrTime'), sub: (pieceFact('city', 'departures', context) || {}).value || '', time: displayTime(step.hhmm, context) };
    }
  }
  // (v24333: in two languages at once, its name and the word with its time)
  function stepSaid(step, inbound, row, context, other) {
    const its = stepWords(step, inbound, row, context);
    if (!other) return its;
    const also = stepWords(step, inbound, row, ckIn(context, other)), both = function (of) { const two = ckHalves([[langOf(context), its], [other, also]].map(function (one) { const said = of(one[1]) || ''; return { lang: one[0], text: said, html: escapeHTML(said) }; })); return two.length > 1 ? two : null; };
    return Object.assign(its, { names: both(function (one) { return one.name; }), words: both(function (one) { return one.word; }) });
  }
  // how many lines its name takes at so many letters a line
  function nameLines(said, ems) { return !said.names ? linesAt(said.name, ems) : ckTogether(said.names) <= ems ? 1 : said.names.reduce(function (sum, half) { return sum + linesAt(half.text, ems); }, 0); }
  function stepsContent(module, context) {
    const pair = Schema.bothOf('flight-piece', module.props, context.family) ? pairLangs(context) : [];
    if (pair.length) context = pairIn(context, pair[0]);
    const row = flightOf(context, 'departures'), way = stepsNow(row, context), count = way.list.length;
    if (!count) return '';
    if (Schema.stepOf(module.props)) return oneStepContent(module, context, row, way, pair[1]);
    const room = boxOf(module, context), inks = gateInks(module, context), wide = room.w > 2.7 * room.h, across = wide && count > 1, alone = wide && count === 1;
    ckFace = ckFaceWidth(context);
    const high = across ? room.h : Math.min(room.h / count, 0.3 * room.w), each = across ? room.w / count : room.w;
    const words = way.list.map(function (step) { return stepSaid(step, way.inbound, row, context, pair[1]); });
    // everything of the fullest step stands in the height it has. (As large with
    // four steps as with five: they do not grow as steps go by. One alone, a
    // flight that is cancelled, does: in a low wide box its symbol, its name and
    // its time stand side by side in the middle, as large as the height allows.)
    const even = room.h / (alone ? 1.3 : count === 1 ? 2.4 : Math.max(count, 5)), least = across ? 0.6 : Math.max(0.6, Math.min(even * 0.3, room.w * 0.062));
    const fits = function (size) {
      return words.every(function (one) {
        const lines = nameLines(one, across ? each / size - 0.9 : each / size - 4.8 - 1.32 * ckEms(one.time || ''));
        return across ? 3.5 + 1.16 * Math.min(2, lines) + (one.sub ? 1 : 0) + (one.time ? 1.4 : 0) + (one.word ? one.words ? 1.8 : 0.9 : 0) <= high / size : Math.max(1.16 * lines + (one.sub ? 1 : 0), one.words && one.word ? (one.time ? 1.5 : 0) + 1.8 : 0) + 0.6 <= even / size;
      });
    };
    const largest = function () {
      let size = Math.max(least, across ? Math.min(high / 5, room.w / Math.max(count, 4) * 0.115) : Math.min(even * 0.38, room.w * 0.062));
      while (size > least && !fits(size)) size = Math.max(least, size * 0.96);
      return size;
    };
    let size = largest();
    // a low strip keeps what is read from afar: the name and the time. First the
    // time takes the colour of its word in its place, then the small line goes.
    const lean = function (drop) { if (across && size < 1.6) { words.forEach(drop); size = largest(); } };
    lean(function (one) { if (one.time && one.word && !one.off) { one.timeTint = one.tint; one.word = one.old = ''; } });
    lean(function (one) { one.sub = ''; });
    const list = way.list.map(function (step, index) { return stepHTML(module, step, words[index], way.list[index + 1], across, each, size, inks); }).join('');
    return gateFrame(module, context, 'fx-steps' + (across ? ' is-across' : alone ? ' is-alone' : ''), inks, room, 'font-size:' + size.toFixed(3) + 'cqw;--row:' + (high / size).toFixed(3) + 'em;--count:' + count, list);
  }
  function stepHTML(module, step, said, next, across, each, size, inks) {
      const group = escapeHTML(module.id), fit = function (name, floor) { return ' data-fit data-fit-floor="' + floor + '" data-fit-group="' + group + ':' + name + '"'; };
      const colour = function (name) { return name ? ' style="color:' + inks.tint(name) + '"' : ''; };
      const time = said.time || said.word ? '<div class="fx-step-when">' + (said.old ? '<s>' + escapeHTML(said.old) + '</s>' : '') + (said.time ? '<b' + colour(said.timeTint) + fit('time', 0.4) + '>' + (said.off ? '<s>' + escapeHTML(said.time) + '</s>' : bdi(said.time)) + '</b>' : '') + (said.word ? '<small' + colour(said.tint) + fit('word', 0.5) + '>' + (said.words ? pairHTML(said.words, 'under') : escapeHTML(said.word)) + '</small>' : '') + '</div>' : '';
      // (the line under a name stays one line, a little smaller where that is enough)
      const free = across ? each / size - 0.8 : each / size - 4.8 - 1.32 * ckEms(said.time || '') - (said.time ? 0 : 0.72 * ckEms(said.word || '')), one = !!said.sub && ckEms(said.sub) * 0.72 * 0.75 <= free;
      return '<div class="fx-step is-' + step.is + (one ? ' is-one' : '') + (next && next.is === 'now' ? ' is-before' : '') + '" data-step="' + step.id + '">' + symbolHTML(STEP_SYMBOL[step.id]) +
        '<div class="fx-step-what"><b' + colour(said.nameTint) + fit('what', 0.5) + '>' + (said.names ? pairHTML(said.names, 1.05 * ckTogether(said.names) <= (across ? each / size - 0.9 : each / size - 4.8 - 1.32 * ckEms(said.time || '')) ? 'side' : 'under') : escapeHTML(said.name)) + '</b>' + (said.sub ? '<small' + fit('sub', 0.5) + '>' + bdi(said.sub) + '</small>' : '') + '</div>' + time + '</div>';
  }
  // v24331 - ONE OF THE STEPS, a part of its own (props.step): as it stood among
  // the others, in letters of its own size, its sign beside its words or over them
  // (props.stand). One that this flight does not have is not there.
  function oneStepContent(module, context, row, way, other) {
    const step = way.list.find(function (one) { return one.id === module.props.step; });
    if (!step) return standsHere(context, 'steps-' + module.props.step);
    const room = boxOf(module, context), inks = gateInks(module, context), across = module.props.stand === 'over', said = stepSaid(step, way.inbound, row, context, other);
    const size = Math.min(safeNumber(module.props.size, 1, Schema.lettersMost(), 2), room.h / (across ? 3.6 : 1.8));
    return gateFrame(module, context, 'fx-steps' + (way.list.length > 1 ? ' is-one-step' : '') + (across ? ' is-across' : ''), inks, room, 'font-size:' + size.toFixed(3) + 'cqw;--row:' + (room.h / size).toFixed(3) + 'em;--count:1', stepHTML(module, step, said, null, across, room.w, size, inks));
  }

  // ── WHAT TO DO NOW ──────────────────────────────────────────────────────
  // The one thing a passenger at the gate does at this moment, in the words of
  // the gate boards for it: { name, head, tint, who, say, symbol }.
  // Waiting: stay seated until called, by zone, by group or by row as that
  // airline calls (js/boarding-sequence.js, the rule of the sign at the gate).
  const SEATED = Object.freeze({ zone: 'seatedUntilZone', groupLabel: 'seatedUntilGroup', rows: 'seatedUntilRow' });
  function seatedWord(code) {
    let unit = '';
    try { unit = page && page.FIDSBoardSeq ? (page.FIDSBoardSeq.plan(code, {}) || {}).unit : ''; } catch (error) { unit = ''; }
    return ownValue(SEATED, unit) || 'seatedUntilGen';
  }
  function movesOf(context) { return (Array.isArray(context.gateMoves) ? context.gateMoves : []).filter(function (move) { return move && move.flight && move.to; }); }
  function todoNow(context) {
    const row = flightOf(context, 'departures'), say = function (key) { return T(key, context); };
    if (!row) {
      const move = movesOf(context)[0];
      if (move) return { name: 'moved', head: say('gateChange'), tint: 'status-warn', who: [move.flight, move.city].filter(Boolean).join(' · '), say: TF('gateMovedProceed', context, { GATE: move.to }), symbol: '' };
      // (no flight is said of a list that was read, as in flightRuleMatches)
      const known = !context.rowsPending && (context.listsRead ? context.listsRead.departures === true : !context.feedDown);
      return known ? { name: 'none', head: '', say: say('appAwaitNext'), symbol: 'plane' } : null;
    }
    const moment = momentOfRow(row, context), board = row.facts && row.facts.board || {};
    switch (moment.name) {
      case 'boarding': return { name: 'boarding', head: say('boardNow'), tint: 'status-good', say: '', symbol: 'boarding-pass' };
      case 'final': return { name: 'final', head: say('stFinalCall'), tint: 'status-good', say: say('paxRemainGo'), symbol: 'bell' };
      case 'closed': return { name: 'closed', head: say('stGateClosed'), tint: 'status-warn', say: say('seeAgent'), symbol: '' };
      case 'cancelled': return { name: 'cancelled', head: say('stCancelled'), tint: 'status-bad', say: say('seeAgent'), symbol: '' };
      case 'delayed': return { name: 'delayed', head: say('stDelayed'), tint: 'status-warn', say: board.upd ? say('pieceNewTime') : moment.late ? say('pieceComesLate') : '', symbol: 'timer' };
      case 'waiting': case 'countdown': return moment.late ? { name: 'late', head: '', say: say('pieceComesLate'), symbol: 'timer' } : { name: 'waiting', head: '', say: say(seatedWord(airlineFromFlight(row[0]).code)), symbol: 'passengers' };
      // (its time is past and nobody said that it left: nobody is told to stay
      // seated any more, nor that the gate is closed, which is not known)
      default: return !moment.past ? null : moment.late ? { name: 'late', head: '', say: say('pieceComesLate'), symbol: 'timer' } : { name: 'past', head: '', say: say('seeAgent'), symbol: '' };
    }
  }
  // Chinese and Japanese have no spaces: a line ends after a comma first, so
  // that no word is cut in two where that can be helped. null for the others.
  function clausesOf(text) { return /[\u3040-\u30ff\u4e00-\u9fff]/.test(text) ? String(text).match(/[^、，。]+[、，。]*/g) : null; }
  function clausesHTML(text) { const parts = clausesOf(text); return parts && parts.length > 1 ? parts.map(function (part) { return '<span class="fx-clause">' + escapeHTML(part) + '</span>'; }).join('') : escapeHTML(text); }
  // how many lines words take at so many ems to a line (Infinity: a word too long)
  function linesAt(text, ems) {
    const free = clausesOf(text), space = free ? 0 : ckEms(' ');
    let lines = text ? 1 : 0, used = 0;
    for (const part of free || String(text).split(' ')) {
      const wide = ckEms(part);
      if (wide > ems && free && ems > 1) { const more = Math.ceil(wide / (ems - 1)); lines += used ? more : more - 1; used = ems; continue; }
      if (wide > ems) return Infinity;
      if (used && used + space + wide > ems) { lines += 1; used = wide; } else used += (used ? space : 0) + wide;
    }
    return lines;
  }
  // The largest its words can be in a box, and the smallest of that over the
  // languages the screen turns through: it stays one size as they change.
  const TODO = Object.freeze({ head: 1.3, who: 0.8, symbol: 2.1, gap: 0.32 });
  function todoSize(now, room, across, words) {
    const mark = now.symbol ? TODO.symbol : 0, most = words ? room.h : Math.min(8, room.h * 0.5);
    let size = most;
    for (let step = 0; step < 70; step += 1, size *= 0.96) {
      const wide = (room.w - (across && mark ? (mark + 0.7) * size : 0)) / size * 0.97;
      const rows = [now, now.also].filter(Boolean).reduce(function (all, one) { return all.concat([[one.head, TODO.head], [one.who, TODO.who], [one.say, 1]]); }, []).filter(function (one) { return one[0]; });
      const high = rows.reduce(function (sum, one) { return sum + linesAt(one[0], wide / one[1]) * one[1] * 1.16; }, 0) + Math.max(0, rows.length - 1 + (mark && !across ? 1 : 0)) * TODO.gap + (across ? 0 : mark);
      if (high * size <= room.h) return size;
    }
    return size;
  }
  function todoContent(module, context) {
    // (a Status beside it has said the word of the moment: here, what to do)
    // (in capitals where it stands in the place of the minutes and they are)
    const large = function (now, its) {
      if (!now || module.props.uppercase !== true) return now;
      const up = function (word) { return word && String(word).toLocaleUpperCase(langOf(its)); };
      return Object.assign({}, now, { head: up(now.head), who: up(now.who), say: up(now.say) });
    };
    // (v24331: the sign of it can be a part of its own, and its words without it)
    const words = Schema.pieceOnly(module.props) === 'value', full = !words || Schema.fillsFull('flight-piece', module.props);
    const whole = function (its) { const now = large(todoNow(its), its); if (now && words) now.symbol = ''; return now && module.saidBeside && now.say ? Object.assign(now, { head: '' }) : now; };
    // (v24333: in two languages, the one under the other; whom it calls once)
    const pair = Schema.bothOf('flight-piece', module.props, context.family) ? pairLangs(context) : [], wholeIn = function (one, two) { const its = whole(one === langOf(context) ? context : ckIn(context, one)), also = its && two && whole(ckIn(context, two)); return also && also.head + also.say !== its.head + its.say ? Object.assign({}, its, { also: Object.assign({}, also, also.who === its.who ? { who: '' } : {}) }) : its; };
    const now = pair.length ? wholeIn(pair[0], pair[1]) : whole(context);
    if (pair.length) context = pairIn(context, pair[0]);
    if (!now) return '';
    const room = boxOf(module, context), inks = gateInks(module, context), others = (Array.isArray(context.turns) ? context.turns : []).filter(function (lang) { return lang !== langOf(context) && pair.indexOf(lang) === -1; });
    const said = [now].concat(others.map(function (lang) { return pair.length ? wholeIn(pair[0], lang) : whole(ckIn(context, lang)); })).filter(Boolean);
    const at = function (across) { ckFace = ckFaceWidth(context); return Math.min.apply(null, said.map(function (one) { return todoSize(one, room, across, words); })); };
    // the symbol over the words, or beside them where they are larger so
    const over = at(false), beside = now.symbol ? at(true) : 0, across = beside > over * 1.12, most = across ? beside : over, mine = full ? 0 : safeNumber(module.props.size, 1, Schema.lettersMost(), 4);
    // (words of a size of their own keep it: the page measures whether there is
    // room, fitText)
    const size = mine || most;
    const align = ['left', 'right'].indexOf(module.props.align) !== -1 ? module.props.align : 'center';
    const line = function (name, text, tint, lang) { return text ? '<' + (name === 'head' ? 'b' : 'span') + ' class="fx-todo-' + name + '"' + (lang ? ' lang="' + lang + '" dir="' + wayOf(lang) + '"' : '') + (tint ? ' style="color:' + inks.tint(tint) + '"' : '') + '>' + (name === 'who' ? bdi(text) : clausesHTML(text)) + '</' + (name === 'head' ? 'b' : 'span') + '>' : ''; };
    return gateFrame(module, context, 'fx-todo is-' + now.name + (across ? ' is-across' : '') + ' is-' + align, inks, room, 'font-size:' + size.toFixed(3) + 'cqw;--symbol-size:' + TODO.symbol + 'em;--gap:' + TODO.gap + 'em',
      '<div class="fx-todo-all" data-fit data-fit-floor="0.3"' + (words && module.props.weight ? ' style="font-weight:' + safeNumber(module.props.weight, 300, 900, 700) + '"' : '') + '>' + (now.symbol ? symbolHTML(now.symbol) : '') + '<div class="fx-todo-words">' + line('head', now.head, now.tint) + (now.also ? line('head', now.also.head, now.also.tint, pair[1]) : '') + line('who', now.who) + line('say', now.say) + (now.also ? line('who', now.also.who) + line('say', now.also.say, '', pair[1]) : '') + '</div></div>');
  }

  // ── YOUR AIRCRAFT ───────────────────────────────────────────────────────
  // The aeroplane of the flight, from the side in the paint of its airline, its
  // name, and the flight it comes in as (js/studio-aircraft.js).
  function aircraftOfRow(row, context) {
    const board = row && row.facts && row.facts.board;
    return board && Aircraft && Flight ? Aircraft.aircraftOf(board, Flight.typeOf(board, context.airport && context.airport.iata || '')) : { name: '', picture: '' };
  }
  // (the flight it comes in as, from where and when: on one line, or the time on a second)
  function craftFrom(comes, city, parted, style, inks) {
    return '<div class="fx-craft-from' + (parted ? ' is-parted' : '') + '" data-fit data-fit-floor="0.5" style="' + style + '">' + symbolHTML('landing') + '<span>' + (parted ? [comes.flight, city] : [comes.flight, city, comes.time]).filter(Boolean).map(bdi).join('<i class="fx-dot"> · </i>') + '</span>' + (parted && comes.time ? '<span class="fx-craft-time">' + bdi(comes.time) + '</span>' : '') + (comes.word ? '<b style="color:' + inks.tint(comes.tint) + '">' + (comes.wordHTML || escapeHTML(comes.word)) + '</b>' : '') + '</div>';
  }
  // (v24333: the word at its end in two languages; what both take is measured)
  function saidTwice(comes, inbound, step, context, other) {
    const more = other && comes.word ? inboundSaid(inbound, step, ckIn(context, other)).word : '';
    if (!more || more === comes.word) return comes.word;
    comes.wordHTML = pairHTML([{ lang: langOf(context), html: escapeHTML(comes.word) }, { lang: other, html: escapeHTML(more) }], 'side');
    return comes.word + ' | ' + more;
  }
  function aircraftContent(module, context) {
    const row = flightOf(context, 'departures'), its = aircraftOfRow(row, context);
    if (!its.name) return '';
    const room = boxOf(module, context), inks = gateInks(module, context), across = !!its.picture && room.w > 3.4 * room.h;
    // (v24333: in two languages its title and the word at the end)
    const pair = Schema.bothOf('flight-piece', module.props, context.family) ? pairLangs(context) : [];
    if (pair.length) context = pairIn(context, pair[0]);
    const way = stepsNow(row, context), step = way.list.find(function (one) { return one.id === 'aircraft'; }), comes = step ? inboundSaid(way.inbound, step, context) : null;
    ckFace = ckFaceWidth(context);
    const titles = pair.length > 1 ? ckWord('pieceAircraft', Object.assign({}, context, { languages: pair })) : [];
    if (comes) comes.word = saidTwice(comes, way.inbound, step, context, pair[1]);
    const label = T('pieceAircraft', context), wide = across ? room.w * 0.5 : room.w;
    // the name as large as it can be, on one line, or on two beside its picture
    // or without one; the rest in shares of it
    const longest = Math.max.apply(null, its.name.split(' ').map(ckEms)), free = across || !its.picture;
    const smallOf = function (name) { return Math.max(name * 0.56, Math.min(1.6, name)); };
    // (foot: the lines under the name; the picture above takes what is left)
    const sizeWith = function (foot) {
      const held = function (most, lines) { let size = most; while (size > 0.8 && size * (1.12 * lines + 0.32) + smallOf(size) * (1.2 + foot) > room.h) size *= 0.97; return size; };
      if (!free) return Math.max(0.8, Math.min(room.h * 0.16, wide * 0.94 / ckEms(its.name), 6));
      const oneLine = held(Math.min(6, wide * 0.94 / ckEms(its.name)), 1), twoLines = held(Math.min(6, wide * 0.94 / longest), 2);
      return Math.max(0.8, twoLines > oneLine && linesAt(its.name, wide * 0.94 / twoLines) > 2 ? oneLine : Math.max(oneLine, twoLines));
    };
    // (where it comes from on one line, or its time on a second)
    const from = comes ? [comes.flight, way.inbound.city].filter(Boolean).join(' · ') : '', when = comes ? [comes.time, comes.word].filter(Boolean).join(' ') : '';
    const usual = sizeWith(comes ? 1.4 : 0), parted = !!from && !!when && (ckEms(from + ' · ' + when) + 2.4) * smallOf(usual) * 0.86 > wide;
    const size = parted && free ? sizeWith(2.6) : usual, small = 'font-size:' + smallOf(size).toFixed(3) + 'cqw';
    const line = comes ? craftFrom(comes, way.inbound.city, parted, small, inks) : '';
    return gateFrame(module, context, 'fx-craft' + (across ? ' is-across' : '') + (its.picture ? '' : ' is-name'), inks, room, 'font-size:' + size.toFixed(3) + 'cqw',
      (its.picture ? '<div class="fx-craft-art"><img src="' + escapeHTML(its.picture) + '" alt="" onerror="this.style.visibility=\'hidden\'"></div>' : '') +
      '<div class="fx-craft-words"><small data-fit data-fit-floor="0.5" style="' + small + '">' + (titles.length > 1 ? pairHTML(titles, 'side') : escapeHTML(label)) + '</small><b data-fit data-fit-floor="0.4">' + bdi(its.name) + '</b>' + line + '</div>');
  }

  // ── LATER AT THIS GATE ──────────────────────────────────────────────────
  // The flights of the gate after the one on the screen, today: the time, the
  // flight, the city. One choice of the list "Flights of the gate"
  // (props.later). As many as its box takes with words that are read from
  // afar; nothing later, nothing drawn. One that is cancelled is not coming,
  // and a flight sold under two numbers is there once.
  function laterRows(context) {
    const rows = context.rows && context.rows.departures || [], zone = pieceZone(context);
    const day = function (ms) { return Strings && ms && zone ? Strings.date(ms, langOf(context), { year: 'numeric', month: 'numeric', day: 'numeric' }, zone) : ''; };
    const at = function (row) { const board = row.facts && row.facts.board; return board && (board._revTs || board._sortTs) || 0; };
    const seen = {}, today = day(flightClock(context));
    const same = function (row) { const facts = row.facts || {}; return (facts.board && facts.board._sortTs || row[3]) + '/' + (facts.code || row[1]); };
    if (rows[0]) seen[same(rows[0])] = true;
    return rows.slice(1).filter(function (row) {
      if (['Cancelled', 'Diverted', 'Departed'].indexOf(row[4]) !== -1 || at(row) && today && day(at(row)) !== today || seen[same(row)]) return false;
      return seen[same(row)] = true;
    });
  }
  function laterContent(module, context) {
    const pair = Schema.bothOf('flight-table', module.props, context.family) ? pairLangs(context) : [];
    if (pair.length) context = pairIn(context, pair[0]);
    const rows = laterRows(context), room = boxOf(module, context), tall = (Number((context.screenShape || {}).height) || 0) > (Number((context.screenShape || {}).width) || 1);
    if (!rows.length) return standsHere(context, 'later');
    // on one line the title stands before the flight; else over the rows
    const least = tall ? 3 : 2.1, line = room.h < least * 2.9 && room.w > 30;
    const head = line ? Math.min(room.h * 0.4, room.w * 0.03) : Math.min(Math.max(least * 0.84, room.h * 0.12), room.w * 0.07, least * 1.4);
    const left = line ? room.h : room.h - head * 1.75, many = line ? 1 : Math.max(1, Math.min(rows.length, 6, Math.floor(left / (least * 1.45))));
    const wide = line ? room.w * 0.72 : room.w, size = Math.max(0.8, Math.min(left / many * 0.66, wide * 0.062, 5.2));
    const group = escapeHTML(module.id), fit = function (name) { return ' data-fit data-fit-floor="0.4" data-fit-group="' + group + ':' + name + '"'; };
    const list = rows.slice(0, many).map(function (row) {
      const facts = row.facts || {}, board = facts.board || {}, city = facts.city || String(row[1] || '').replace(/\s*\([A-Z0-9]{3,4}\)$/, '');
      return '<b' + fit('time') + '>' + bdi(displayTime(board.upd || board.time || row[3], context)) + '</b><span' + fit('flight') + '>' + bdi(row[0]) + '</span><span' + fit('city') + '>' + bdi(/^[A-Z0-9]{3,4}$/.test(city) ? '' : city) + '</span>';
    }).join('');
    return gateFrame(module, context, 'fx-later' + (line ? ' is-line' : ''), gateInks(module, context), room, 'font-size:' + size.toFixed(3) + 'cqw;--rows:' + many,
      // (v24331: the title can be a part of its own: its place is free then)
      '<small class="fx-later-title" data-fit data-fit-floor="0.5" style="font-size:' + head.toFixed(3) + 'cqw' + (module.props.showTitle === false ? ';visibility:hidden' : '') + '">' + (pair.length > 1 ? pairHTML(ckWord('laterAtGate', Object.assign({}, context, { languages: pair })), line ? 'under' : 'side') : escapeHTML(T('laterAtGate', context))) + '</small><div class="fx-later-list">' + list + '</div>');
  }

  // ── THE THREE STEPS OF CHECK-IN (v24310) ────────────────────────────────
  // For a check-in hall: a picture and a line for each, in the languages that
  // the screen shows at once. Pictures of things, never of people.
  const DESK_STEPS = Object.freeze([
    Object.freeze({ prop: 'stepOnline', key: 'checkinOnline', art: '<rect class="fx-art-line" x="58" y="16" width="84" height="168" rx="16"/><path class="fx-art-line" d="M90 34h20"/><circle class="fx-art-full" cx="100" cy="104" r="29"/><path class="fx-art-in" d="M87 105l9 10 18-21"/>' }),
    Object.freeze({ prop: 'stepBags', key: 'checkinBags', art: '<rect class="fx-art-line" x="42" y="62" width="116" height="106" rx="16"/><path class="fx-art-line" d="M76 62V40a12 12 0 0 1 12-12h24a12 12 0 0 1 12 12v22M68 168v14M132 168v14"/><path class="fx-art-mark" d="M100 86v44M80 112l20 20 20-20"/>' }),
    Object.freeze({ prop: 'stepSecurity', key: 'checkinSecurity', art: '<path class="fx-art-line" d="M44 142V42a16 16 0 0 1 16-16h80a16 16 0 0 1 16 16v100"/><rect class="fx-art-line" x="13" y="142" width="174" height="38" rx="19"/><path class="fx-art-dots" d="M34 161h0M67 161h0M100 161h0M133 161h0M166 161h0"/><rect class="fx-art-full" x="69" y="85" width="62" height="45" rx="8"/><path class="fx-art-hold" d="M87 85v-8a7 7 0 0 1 7-7h12a7 7 0 0 1 7 7v8"/>' })
  ]);
  // The airlines whose own pages say that online check-in opens 24 hours before
  // (read on 2026-12-30). For any other the line stays away until staff, who
  // know, turn it on (props.sayHours).
  const DAY_BEFORE = Object.freeze(['AC', 'PB', 'PD', 'WS']);
  function saysHours(props, context) {
    const airline = context.checkin && context.checkin.airline;
    return props.sayHours === 'yes' || props.sayHours !== 'no' && !!airline && DAY_BEFORE.indexOf(airline.code) !== -1;
  }
  // a word with a hyphen stays in one piece ("Enregistrez-vous")
  function unbroken(text) {
    return clausesOf(text) ? clausesHTML(text) : String(text).split(' ').map(function (word) { return word.indexOf('-') === -1 ? escapeHTML(word) : '<span class="fx-clause">' + escapeHTML(word) + '</span>'; }).join(' ');
  }
  // v24331 - one thing of one of them, a part of its own: its picture, its words,
  // from when, or the arrow to the next
  function deskThing(module, context, step, langs, hours) {
    const props = module.props, only = Schema.pieceOnly(props), dir = context.direction === 'rtl' ? 'rtl' : 'ltr', over = props.stand !== 'beside', size = safeNumber(props.size, 1, Schema.lettersMost(), 2);
    if (only === 'icon') return '<div class="fx-desk-alone is-' + only + '" dir="' + dir + '"><svg viewBox="9 9 182 182" aria-hidden="true">' + step.art + '</svg></div>';
    if (only === 'line') return '<div class="fx-desk-alone is-' + only + '" dir="' + dir + '" style="font-size:' + size + 'cqw' + (ckRgb(props.color) ? ';--next:' + props.color : '') + '"><i class="fx-desk-next" aria-hidden="true"></i></div>';
    const key = only === 'under' ? step.prop === 'stepOnline' && hours ? 'checkinDay' : '' : step.key;
    if (!key) return standsHere(context, 'checkin-steps');
    const ink = safeColor(props.color, '#ffffff'), align = ['left', 'center', 'right'].indexOf(props.align) !== -1 ? props.align : over ? 'center' : dir === 'rtl' ? 'right' : 'left';
    return '<div class="fx-desk-alone is-' + only + '" dir="' + dir + '" data-fit data-fit-floor="' + Math.min(0.4, 1 / size).toFixed(3) + '" style="font-family:' + escapeHTML(ckFont(context)) + ';font-size:' + size + 'cqw;font-weight:' + safeNumber(props.weight, 300, 900, only === 'under' ? 600 : 800) + ';color:' + inkOf(module, context, ink) + ';text-align:' + align + '">' +
      langs.map(function (lang, index) { return '<span' + (index ? ' class="is-second"' : '') + ' lang="' + lang + '" dir="auto"' + (index ? ' style="font-size:' + (only === 'under' ? 0.92 : 0.82) + 'em"' : '') + '>' + unbroken(Strings.bs(key, lang)) + '</span>'; }).join('') + '</div>';
  }
  function deskStepsContent(module, context) {
    const props = module.props || {}, steps = DESK_STEPS.filter(function (step) { return props[step.prop] !== false; });
    if (!steps.length || !Strings) return standsHere(context, 'checkin-steps');
    const desk = context.family === 'checkin', lead = desk ? ckLead(context) : langOf(context), langs = desk ? ckLangs(context) : [lead], hours = saysHours(props, context);
    if (Schema.pieceOnly(props)) return deskThing(module, context, steps[0], langs, hours);
    const whole = boxOf(Object.assign({}, module, { props: { surface: 'solid' } }), context), pad = whole.pad * 0.6, room = { w: whole.w, h: whole.h + 2 * (whole.pad - pad), pad: pad, side: whole.side }, count = steps.length, across = room.w > 1.5 * room.h;
    const linesIn = function (langs) {
      return steps.map(function (step) {
        const line = function (key, size, name) { return function (lang, index) { return { lang: lang, text: Strings.bs(key, lang), size: size * (index ? (size < 1 ? 0.92 : 0.82) : 1), name: name + (index ? ' is-second' : '') }; }; };
        return langs.map(line(step.key, 1, 'fx-desk-what')).concat(step.prop === 'stepOnline' && hours ? langs.map(line('checkinDay', 0.66, 'fx-desk-when')) : []);
      });
    };
    const said = linesIn(langs);
    // (on a list that turns through its languages, one size for all of them)
    const turns = desk ? [] : (Array.isArray(context.turns) ? context.turns : []).filter(function (lang) { return lang !== lead; }), all = said.concat.apply(said, turns.map(function (lang) { return linesIn([lang]); }));
    ckFace = ckFaceWidth(context);
    // the largest its words can be: two lines of each at most, and a picture
    // that keeps its share of the height
    const gap = across ? room.w * 0.075 : 0, each = across ? (room.w - gap * (count - 1)) / count : room.w, high = across ? room.h : room.h / count;
    const beside = Math.min(high * 0.86, room.w * 0.26);
    const tallest = function (size) {
      return Math.max.apply(null, all.map(function (lines) {
        return lines.reduce(function (sum, one) { const many = linesAt(one.text, (across ? each : each - beside - size) * 0.97 / (size * one.size)); return sum + (many > 2 ? Infinity : many * 1.16 + 0.1) * one.size * size; }, 0);
      }));
    };
    let size = across ? Math.min(each * 0.16, room.h * 0.16) : Math.min(high * 0.34, room.w * 0.09);
    while (size > 0.9 && tallest(size) > high * (across ? 0.5 : 0.92)) size *= 0.96;
    const art = across ? Math.max(2, Math.min(high - Math.min(tallest(size), high * 0.7) - size * 0.3, each * 0.9)) : beside;
    const list = steps.map(function (step, index) {
      return (index ? '<i class="fx-desk-next" aria-hidden="true"></i>' : '') + '<div class="fx-desk-step"><svg viewBox="9 9 182 182" aria-hidden="true">' + step.art + '</svg><div class="fx-desk-words" data-fit data-fit-floor="0.4" data-fit-group="' + escapeHTML(module.id) + ':desk">' +
        said[index].map(function (one) { return '<span class="' + one.name + '" lang="' + one.lang + '" dir="auto" style="font-size:' + one.size.toFixed(3) + 'em">' + unbroken(one.text) + '</span>'; }).join('') + '</div></div>';
    }).join('');
    return gateFrame(module, context, 'fx-desk' + (across ? ' is-across' : ''), { ink: '#ffffff' }, Object.assign(room, { side: room.side + 1.2 }), (desk ? ckSquare(context) : '') + 'font-size:' + size.toFixed(3) + 'cqw;--art:' + art.toFixed(3) + 'cqw;--gap:' + gap.toFixed(3) + 'cqw', list);
  }

  // v24331 - ONE THING OF THEM, a part of its own (studio-schema.js PIECE_ONLY).
  // What it says now: { html, tint, past, weight, art }, null where this flight has
  // none of it. (The words of What to do now are todoContent without its sign.)
  // (also: the context in a second language, where both stand together, and how: lay)
  function gateThing(module, context, inks, also, lay) {
    const props = module.props, only = Schema.pieceOnly(props), row = flightOf(context, 'departures'), up = function (word) { return word && props.uppercase === true ? String(word).toLocaleUpperCase(langOf(context)) : word || ''; };
    const plain = function (word, more) { return word ? Object.assign({ html: clausesHTML(up(word)) }, more) : null; };
    if (props.shows === 'todo') {
      const now = todoNow(context);
      if (!now) return null;
      if (only === 'icon') return now.symbol ? { art: symbolHTML(now.symbol) } : null;
      if (only === 'title') return plain(now.head, { tint: now.tint });
      const other = also && only === 'under' ? todoNow(also) : null, two = other && other.say && other.say !== now.say ? [[langOf(context), now.say], [langOf(also), other.say]].map(function (one) { return { lang: one[0], text: one[1], html: clausesHTML(props.uppercase === true ? String(one[1]).toLocaleUpperCase(one[0]) : one[1]) }; }) : null;
      return only === 'under' && (now.say || now.who) ? { html: (now.who ? '<span class="fx-piece-who">' + bdi(up(now.who)) + '</span>' : '') + (two ? pairHTML(two, lay) : clausesHTML(up(now.say))) } : null;
    }
    const way = stepsNow(row, context);
    if (props.shows === 'aircraft') {
      const its = aircraftOfRow(row, context), step = way.list.find(function (one) { return one.id === 'aircraft'; });
      if (!its.name) return null;
      if (only === 'icon') return its.picture ? { art: '<img class="fx-piece-plane" src="' + escapeHTML(its.picture) + '" alt="" onerror="this.style.visibility=\'hidden\'">' } : null;
      if (only === 'title') return plain(T('pieceAircraft', context));
      if (only !== 'under') return { html: bdi(up(its.name)) };
      if (!step) return null;
      const comes = inboundSaid(way.inbound, step, context), room = boxOf(module, context), pair = Schema.bothOf('flight-piece', props, context.family) ? pairLangs(context) : [], more = pair.length ? saidTwice(comes, way.inbound, step, context, pair[1]) : comes.word, size = safeNumber(props.size, 1, Schema.lettersMost(), 2);
      ckFace = ckFaceWidth(context);
      const wide = ckEms([comes.flight, way.inbound.city, [comes.time, more].filter(Boolean).join(' ')].filter(Boolean).join(' · ')) + 2.4;
      // (props.stand 'over': its time under it, as staff chose or as it stood)
      return { html: craftFrom(comes, way.inbound.city, !!comes.time && room.h > 2 * size && (props.stand === 'over' || wide * size * 0.86 > room.w), '', inks) };
    }
    const step = way.list.find(function (one) { return one.id === Schema.stepOf(props); });
    if (!step) return null;
    // (nor for the only step there is, as where they stand together)
    if (only === 'light') return step.is === 'now' && way.list.length > 1 ? { art: '<i class="fx-piece-light"' + (ckRgb(props.color) ? ' style="background:' + props.color + '40"' : '') + '></i>' } : null;
    const pair = only !== 'title' && only !== 'under' && Schema.bothOf('flight-piece', props, context.family) ? pairLangs(context) : [], said = stepSaid(step, way.inbound, row, context, pair[1]), past = step.is === 'past';
    if (only === 'icon') return { art: symbolHTML(STEP_SYMBOL[step.id]), past: past };
    if (only === 'title') return plain(said.name, { tint: said.nameTint, past: past, weight: step.is === 'now' ? 800 : 700 });
    if (only === 'under') return said.sub ? { html: bdi(up(said.sub)), past: past } : null;
    if (only === 'line' || !said.time && !said.word) return null;
    return { past: past, html: (said.old ? '<s>' + escapeHTML(said.old) + '</s>' : '') + (said.time ? '<span>' + (said.off ? '<s class="is-off">' + escapeHTML(said.time) + '</s>' : bdi(said.time)) + '</span>' : '') +
      (said.word ? '<small' + (said.tint ? ' style="color:' + inks.tint(said.tint) + '"' : '') + '>' + (said.words ? pairHTML(said.words.map(function (half) { return Object.assign({}, half, { html: escapeHTML(up(half.text)) }); }), 'under') : escapeHTML(up(said.word))) + '</small>' : '') };
  }
  function isGateThing(props) { const only = Schema.pieceOnly(props); return !!only && !(props.shows === 'todo' && only === 'value'); }
  function gateThingContent(module, context) {
    const props = module.props, only = Schema.pieceOnly(props), inks = gateInks(module, context), way = Schema.bothOf('flight-piece', props, context.family), pair = way ? pairLangs(context) : [];
    if (pair.length) context = pairIn(context, pair[0]);
    const its = gateThing(module, context, inks, pair[1] ? ckIn(context, pair[1]) : null, way);
    if (its && !its.art && pair[1] && (only === 'title' || only === 'under' && props.shows === 'steps')) { const two = ckHalves(pair.map(function (lang) { const one = gateThing(module, ckIn(context, lang), inks); return { lang: lang, text: '', html: one && one.html || '' }; })); if (two.length > 1) its.html = pairHTML(two, way); }
    // (the light of another step: nothing is there now, in the editor too)
    if (!its) return only === 'light' ? '' : standsHere(context, props.shows + '-' + only) || standsHere(context, props.shows);
    const align = ['left', 'center', 'right'].indexOf(props.align) !== -1 ? props.align : only === 'icon' ? 'center' : context.direction === 'rtl' ? 'right' : 'left';
    const name = 'is-only-' + only + ' is-gate is-of-' + props.shows + (inks.pale ? ' is-on-pale' : '') + (inks.brand ? ' is-on-brand' : '') + (its.past ? ' is-past' : ''), dir = context.direction === 'rtl' ? 'rtl' : 'ltr';
    if (its.art) return '<div class="fx-piece is-only ' + name + '" lang="' + langOf(context) + '" dir="' + dir + '" data-fact="' + escapeHTML(props.shows) + '" style="--to:' + align + ';color:' + inks.ink + '">' + its.art + '</div>';
    const full = Schema.fillsFull('flight-piece', props), size = full ? Number(fullSize(boxOf(module, context).h / 1.1)) : safeNumber(props.size, 1, Schema.lettersMost(), 2);
    return '<div class="fx-piece is-only ' + name + '" lang="' + langOf(context) + '" dir="' + dir + '" data-fact="' + escapeHTML(props.shows) + '" data-fit' + (full ? ' data-fit-full' : '') + ' data-fit-floor="' + Math.min(0.2, 1 / size).toFixed(3) + '" style="font-family:' + escapeHTML(ckFont(context)) + ';font-size:' + size + 'cqw;' + spaced(props) + 'font-weight:' + safeNumber(props.weight, 300, 900, its.weight || 700) + ';color:' + (its.tint ? inks.tint(its.tint) : inks.ink) + ';--to:' + align + ';text-align:' + align + '">' +
      '<div class="fx-piece-says">' + its.html + '</div></div>';
  }
  function gatePieceContent(module, context) {
    const shows = module.props.shows;
    return shows === 'todo' ? todoContent(module, context) : shows === 'steps' ? stepsContent(module, context) : aircraftContent(module, context);
  }
  // what they show by the clock (pieceTurn): the page draws again when it changes
  function gatePieceTurn(props, context) {
    if (props.shows === 'todo') { const now = todoNow(context); return now ? [now.name, now.say, now.who || ''].join('/') : ''; }
    return stepsNow(flightOf(context, 'departures'), context).list.map(function (step) { return [step.id, step.is, step.ts, step.said, step.arrived ? 1 : 0].join(':'); }).join('/');
  }

  // (v24328: its words in capitals, in the language they are in)
  function inCapitals(props, context, fact) {
    if (props.uppercase !== true || !fact || fact.art) return fact;
    const large = function (word) { return word ? String(word).toLocaleUpperCase(langOf(context)) : word; };
    return Object.assign({}, fact, { value: large(fact.value), sub: large(fact.sub), unit: large(fact.unit), old: large(fact.old), label: large(fact.label) });
  }
  function flightPieceContent(module, context) {
    const props = module.props, side = Schema.flightSide(context.family, props);
    if (module.saidBeside && props.shows === 'status') return standsHere(context, props.shows);
    if (isGatePiece(props, context)) return isGateThing(props) ? gateThingContent(module, context) : gatePieceContent(module, context) || standsHere(context, props.shows);
    // (v24333: in two languages at once, in the first of them what is no word)
    const way = Schema.bothOf('flight-piece', props, context.family), pair = way ? pairLangs(context) : [], screen = context;
    if (pair.length) context = pairIn(screen, pair[0]);
    // (v24335: a title by itself is in capitals until staff switch that off)
    const written = Schema.isTitle(props) && props.uppercase === false;
    const factIn = function (its) { return inCapitals(props, its, its.family === 'checkin' ? null : pieceFact(props.shows, side, written ? Object.assign({}, its, { asWritten: true }) : its, props.here === true)); };
    const fact = factIn(context), full = Schema.fillsFull('flight-piece', props), more = pair[1] ? factIn(ckIn(screen, pair[1])) : null;
    // (the city in the title of the weather is no word: it is said once)
    const halves = function (key) {
      let said = [fact, more].map(function (its) { return its && its[key] || ''; });
      const parts = key === 'label' && props.shows === 'weather' ? said.map(function (one) { return one.split(' · '); }) : [];
      if (parts.length && parts[0].length === 2 && parts[0][1] === parts[1][1]) said = parts[0][0] === parts[1][0] ? said.slice(0, 1) : [parts[0][0], said[1]];
      return ckHalves(said.map(function (one, index) { return { lang: pair[index], text: one, html: key === 'value' ? whole(one) : escapeHTML(one) }; }));
    };
    const said2 = function (key, how, size) { if (!more || !fact[key]) return escapeHTML(fact[key]); const two = halves(key); ckFace = ckFaceWidth(context); return pairHTML(two, size ? pairWay(how, two, size, boxOf(module, context).w, { high: boxOf(module, context).h }) : how); };
    // A small line of a piece in two languages has a size of its own, so that it is
    // whole in its box and never makes the fact smaller. share: of the letters of
    // the fact, least: what it never goes under there
    const small2 = function (key, name, share, mine, least) {
      const two = halves(key);
      if (two.length < 2) return '<small class="' + name + '">' + pairHTML(two, 'side') + '</small>';
      ckFace = ckFaceWidth(context);
      const wide = boxOf(module, context).w * 0.98, most = Math.max(share * mine, least), side = Math.min(most, wide / ckTogether(two)), under = Math.min(most, wide / ckLongest(two)), lay = side >= 0.7 * under ? 'side' : 'under', at = lay === 'side' ? side : under;
      return '<small class="' + name + '" data-fit data-fit-floor="0.5" style="overflow:hidden;font-size:max(' + (at / mine).toFixed(4) + 'em,' + Math.min(at, least).toFixed(3) + 'cqw)">' + pairHTML(two, lay) + '</small>';
    };
    const align = props.align === 'center' || props.align === 'right' || props.align === 'left' ? props.align : context.direction === 'rtl' ? 'right' : 'left', set = behindNow(module, context);
    // (an airline may have its lettering and no square)
    const lettered = fact && props.shows === 'logo' ? airlineLettering(module, context, align) : '';
    if (lettered) return lettered;
    if (!fact || !(fact.art || fact.value)) {
      // (of a piece taken apart its number says what stands here, and that is enough)
      return Schema.saysFact(props) ? standsHere(context, props.shows) : '';
    }
    // (a square with the corners it has in the rows of the lists: a tile, and
    // not a picture stuck on, where its colour is not that of the screen)
    if (fact.art) return '<div class="fx-piece-logo' + plateClass(props, set) + (set && credited(set.picture) ? ' has-credit' : '') + '" dir="ltr" style="' + plateStyle(set) + 'justify-content:' + ({ left: 'flex-start', center: 'center', right: 'flex-end' })[align] + '"><img src="' + escapeHTML(fact.art) + '" alt="' + escapeHTML(airlineFromFlight(flightOf(context, side)[0]).name) + '"' + orOurs(airlineFromFlight(flightOf(context, side)[0]).code, 'square') + '></div>';
    const whole = function (word) { return escapeHTML(word).replace(/\S*-\S*/g, function (part) { return '<span class="fx-whole">' + part + '</span>'; }); };
    const under = brandUnder(module, context), ink = under ? inkOf(module, context, safeColor(props.color, '#ffffff')) : safeColor(props.color, pieceInk(context.screenGround, props));
    // (a part taken from a piece stands on a box that was its ground: how dark it
    // is under it, its own letters say)
    const pale = under || Schema.pieceOnly(props) ? darkInk(ink) : pieceInk(context.screenGround, props) !== '#ffffff';
    const only = Schema.pieceOnly(props), ownSize = full ? Number(fullSize(boxOf(module, context).h / 1.06)) : safeNumber(props.size, 1, Schema.lettersMost(), 4), title = fact.label && (only ? only === 'title' : pieceLabelled(props)) ? said2('label', only ? way : 'side', only ? ownSize : 0) : '';
    const words = props.shows === 'city' || props.shows === 'airline' || props.shows === 'status';
    const tint = fact.tint && under ? ' style="color:' + tintOn(fact.tint, under, ink) + '"' : '';
    const value = '<span class="fx-piece-value' + (fact.tint ? ' ' + fact.tint : '') + '"';
    // (a card strikes the time that holds no more, and so does a part taken from one)
    const twice = more && props.shows === 'status' ? halves('value') : [], off = fact.off === true && (props.fitBox === true || !!only), said = twice.length > 1 ? pairHTML(twice, way) : words ? whole(fact.value) : '<bdi>' + escapeHTML(fact.value) + '</bdi>', old = off ? '' : fact.old;
    const icon = fact.weather && only !== 'bare' ? wxIconHTML(fact.weather) : '', beside = fact.unit && only !== 'bare' ? ' <small>' + escapeHTML(fact.unit) + '</small>' : '';
    const print = icon + (old ? '<s>' + escapeHTML(old) + '</s> ' : '') +
      (off ? '<s class="is-off">' + said + '</s>' : said) + beside + '</span>';
    const face = 'font-family:' + escapeHTML(ckFont(context)) + ';', look = 'font-weight:' + safeNumber(props.weight, 300, 900, 700) + ';color:' + ink + ';text-align:' + align + ';';
    const classes = 'fx-piece' + (words ? '' : ' is-whole') + (pale ? ' is-on-pale' : '') + (under ? ' is-on-brand' : '');
    // v24323 - ONE THING OF IT, a part of its own: in its own size, on the line
    // it had in the piece
    if (only) {
      // (a picture is as large as its box)
      if (only === 'icon') return icon && '<div class="' + classes + ' is-only is-only-icon" dir="' + (context.direction === 'rtl' ? 'rtl' : 'ltr') + '" data-fact="' + escapeHTML(props.shows) + '" style="--to:' + align + '">' + icon + '</div>';
      const small = only === 'under' ? fact.sub || fact.unit : '';
      const inner = only === 'title' ? title && '<small class="fx-piece-label">' + title + '</small>' :
        only === 'under' ? small && '<small class="fx-piece-sub">' + said2(fact.sub ? 'sub' : 'unit', way, ownSize) + '</small>' :
        value + tint + '>' + print + (only === 'value' && fact.sub ? '<small class="fx-piece-sub">' + said2('sub', 'side') + '</small>' : '');
      // (large letters go down as far as small ones before a word is cut; the
      // times of two cards alike are one size, as on the cards)
      const size = ownSize, at = module.layout || {};
      const held = !words && (only === 'value' || only === 'bare') ? ' data-fit-group="piece:' + safeNumber(at.w, 0, 100, 0).toFixed(1) + 'x' + safeNumber(at.h, 0, 100, 0).toFixed(1) + ':' + size + '"' : '';
      if (!inner) return only === 'value' || only === 'bare' ? standsHere(context, props.shows) : '';
      return '<div class="' + classes + ' is-only is-only-' + only + '" dir="' + (context.direction === 'rtl' ? 'rtl' : 'ltr') + '" data-fact="' + escapeHTML(props.shows) + '" data-fit' + (full ? ' data-fit-full' : '') + ' data-fit-floor="' + Math.min(0.2, 1 / size).toFixed(3) + '"' + held + ' style="' + face + 'font-size:' + size + 'cqw;' + spaced(props) + look + '">' + inner + '</div>';
    }
    // v24310 - A CARD ("Fill its box"): the small word and the fact take their
    // sizes from the box and not from each other, so that two boxes of one size
    // are two cards alike, whatever they show. A size is a share of the height,
    // held to a share of the width for a narrow one. The facts that are one
    // thing (a time, a gate) are all as large as the longest of them; a name
    // may take a second line, or a smaller size of its own.
    if (props.fitBox === true) {
      const room = boxOf(module, context), sub = !!fact.sub, box = room.w.toFixed(1) + 'x' + room.h.toFixed(1) + (sub ? 's' : '');
      const small = title ? Math.max(1, Math.min(0.185 * room.h, 0.11 * room.w)) : 0, under2 = sub ? Math.max(1, Math.min(0.18 * room.h, 0.09 * room.w)) : 0;
      // (its title in two languages: one under the other where it would be too small)
      ckFace = ckFaceWidth(context);
      const both = title && more ? halves('label') : [], over1 = both.length > 1 && room.w / ckTogether(both) < 0.7 * small, smallAt = over1 ? Math.min(small, room.w / ckLongest(both)) : small, heading = over1 ? pairHTML(both, 'under') : title;
      const left = room.h - (smallAt * (over1 ? 2 : 1) + under2) * 1.2 - ((small ? 1 : 0) + (sub ? 1 : 0)) * 0.06 * room.h;
      // (how wide it is printed: a struck time and a unit are half as large)
      ckFace = ckFaceWidth(context);
      const over2 = twice.length > 1 && way === 'under';
      const ems = (twice.length > 1 ? over2 ? ckLongest(twice) : ckTogether(twice) : ckEms(fact.value)) + (old ? 0.5 * ckEms(old + ' ') : 0) + (fact.unit ? 0.5 * ckEms('  ' + fact.unit) : 0) + (fact.weather ? 1.75 : 0);
      const lone = 0.94 * room.w / ems, two = over2 ? Math.min(left / 2.3, lone) : words && twice.length < 2 && /\s/.test(fact.value) ? Math.min(left / 2.3, 0.94 * room.w / Math.max.apply(null, fact.value.split(' ').map(ckEms))) : 0;
      const big = Math.max(1.2, Math.min(left / 1.1, room.h > room.w ? Infinity : 0.62 * room.h, words ? 0.26 * room.w : Infinity, over2 ? two : Math.max(lone, two)));
      const at = function (size) { return 'font-size:' + size.toFixed(3) + 'cqw'; };
      // (a number with its unit beside it, or in a high box, where the number
      // is a good deal larger so, with the unit under it)
      const unit = fact.unit ? Math.max(1, Math.min(0.13 * room.h, 0.13 * room.w)) : 0;
      const over = unit ? Math.min((left - 1.2 * unit) / 1.02, 0.94 * room.w / Math.max(ckEms(fact.value), ckEms('00'))) : 0, stacked = over > big * 1.25;
      if (stacked) return '<div class="' + classes + ' is-card is-stacked" dir="' + (context.direction === 'rtl' ? 'rtl' : 'ltr') + '" data-fact="' + escapeHTML(props.shows) + '" style="' + face + look + 'padding:' + room.pad.toFixed(2) + 'cqw ' + room.side.toFixed(2) + 'cqw;gap:0">' +
        (title ? '<small class="fx-piece-label" data-fit data-fit-floor="0.4" style="' + at(smallAt) + '">' + heading + '</small>' : '') +
        '<span class="fx-piece-value" data-fit data-fit-floor="0.2" style="' + at(over) + '"><bdi>' + escapeHTML(fact.value) + '</bdi></span><small class="fx-piece-sub" data-fit data-fit-floor="0.4" style="' + at(unit) + '">' + said2('unit', 'side', unit) + '</small></div>';
      const held = words ? '' : ' data-fit-group="card:' + box + ':fact"', tone = fact.tint && (under || paleGlass(module, context)) ? ';color:' + tintOn(fact.tint, under || paleGlass(module, context), ink) : '';
      const drawn = ' data-fit data-fit-floor="0.2"' + held + ' style="' + at(big) + ';max-height:' + left.toFixed(2) + 'cqw' + tone + '">';
      return '<div class="' + classes + ' is-card" dir="' + (context.direction === 'rtl' ? 'rtl' : 'ltr') + '" data-fact="' + escapeHTML(props.shows) + '" style="' + face + look + 'padding:' + room.pad.toFixed(2) + 'cqw ' + room.side.toFixed(2) + 'cqw;gap:' + (0.06 * room.h).toFixed(2) + 'cqw">' +
        (title ? '<small class="fx-piece-label" data-fit data-fit-floor="0.4"' + (fact.weather || over1 ? '' : ' data-fit-group="card:' + box + ':word"') + ' style="' + at(smallAt) + '">' + heading + '</small>' : '') +
        value + drawn + print +
        (fact.sub ? '<small class="fx-piece-sub" data-fit data-fit-floor="0.4" style="' + at(under2) + '">' + said2('sub', 'side') + '</small>' : '') + '</div>';
    }
    const mine = safeNumber(props.size, 1, Schema.lettersMost(), 4), style = face + 'font-size:' + mine + 'cqw;' + look;
    return '<div class="' + classes + '" dir="' + (context.direction === 'rtl' ? 'rtl' : 'ltr') + '" data-fact="' + escapeHTML(props.shows) + '" data-fit data-fit-floor="0.2" style="' + style + '">' +
      (!title ? '' : more ? small2('label', 'fx-piece-label', 0.38, mine, 3400 / (Number((context.canvas || {}).width) || 1920)) : '<small class="fx-piece-label">' + title + '</small>') +
      value + tint + '>' + print +
      (!fact.sub ? '' : more ? small2('sub', 'fx-piece-sub', 0.46, mine, 0) : '<small class="fx-piece-sub">' + escapeHTML(fact.sub) + '</small>') + '</div>';
  }
  // v24310 - WHEN A PART HAS NOTHING TO SHOW. The minutes to boarding are there
  // for an hour and a half and gone when boarding begins; of some cities there
  // is no photo, and of some flights nobody knows the aeroplane: a large empty
  // place on a screen. Where staff chose it (props.instead) the same place says
  // something else of the flight meanwhile: What to do now for the minutes,
  // and for a photo and an aeroplane the steps of the flight or What to do now,
  // the first that has something to say and is not on the screen already.
  // And an airline we have no logo of has its name there, in letters, on a
  // screen that wears the colour of the airline.
  const STANDS_IN = Object.freeze({ photo: Object.freeze(['steps', Schema.NO_MINUTES]), aircraft: Object.freeze([Schema.NO_MINUTES, 'steps']) });
  // what a part is there to show (the place of the minutes counts as What to do
  // now all the time, or the others would change places with it)
  function partShows(module) {
    const props = module.props || {};
    return module.type !== 'flight-piece' || !Schema.saysFact(props) ? '' : props.shows === 'countdown' && props.instead === true ? Schema.NO_MINUTES : props.shows;
  }
  // (beside a Status, What to do now has more to say than the word of the moment)
  function hasToSay(shows, context, beside) {
    if (shows === 'steps') return stepsNow(flightOf(context, 'departures'), context).list.length > 0;
    const now = todoNow(context);
    return !!now && (!beside || !!now.say);
  }
  // (an advert with no picture yet, in the place kept for it, hides nothing)
  // (nor one whose pictures are not on now)
  function emptyAdvert(module, context) { const props = module.props || {}; return module.type === 'advertisement' && (adPictures(props).length ? !adPicturesNow(module, context).length : props.quiet === true && !props.headline && !props.body); }
  function coveredBy(module, index, parts, context) {
    const at = module.layout || {}, mine = Number(module.order) || 0;
    return parts.some(function (other, place) {
      const over = other.layout || {}, its = Number(other.order) || 0;
      if (other === module || its < mine || its === mine && place < index || emptyAdvert(other, context)) return false;
      return Math.min(at.x + at.w, over.x + over.w) - Math.max(at.x, over.x) > 0.1 && Math.min(at.y + at.h, over.y + over.h) - Math.max(at.y, over.y) > 0.1;
    });
  }
  // whether a part is on the screen now: a piece of the flight with nothing to
  // say has no ground either (moduleHTML)
  function isDrawn(module, context) {
    const props = module.props || {};
    if (module.type !== 'flight-piece') return true;
    if (module.saidBeside && props.shows === 'status') return false;
    if (isGatePiece(props, context) && isGateThing(props)) return !!gateThing(module, context, gateInks(module, context));
    if (isGatePiece(props, context) && Schema.stepOf(props)) return stepsNow(flightOf(context, 'departures'), context).list.some(function (step) { return step.id === props.step; });
    if (isGatePiece(props, context)) return props.shows === 'aircraft' ? !!aircraftOfRow(flightOf(context, 'departures'), context).name : hasToSay(props.shows, context);
    const fact = context.family === 'checkin' ? null : pieceFact(props.shows, Schema.flightSide(context.family, props), context, props.here === true);
    const only = Schema.pieceOnly(props);
    return !!fact && !!(fact.art || fact.value && (only === 'title' ? fact.label : only === 'under' ? fact.sub || fact.unit : only === 'icon' ? fact.weather : true));
  }
  function wearsAirline(parts, canvas) {
    return !!canvas && canvas.backgroundFrom === Schema.AIRLINE_COLOUR || parts.some(function (part) { const props = part.props || {}; return Schema.wearsTheirs(props) || [props.surface, props.plate].indexOf(Schema.AIRLINE_COLOUR) !== -1; });
  }
  // v24323 - WHERE WHAT STANDS IN FOR THE MINUTES STANDS, once they are taken
  // apart: on the whole of the card they were on, as before, and not on the
  // line of the number alone. Only on the ground that came from the card
  // (props.card), in the same section, with nothing else of the screen on it: a
  // Colour box of staff's own under them was never their card.
  function cardPlace(module, parts, canvas) {
    const at = module.layout;
    if (!at || !module.section || !Schema.pieceOnly(module.props)) return at;
    const card = parts.filter(function (part) { return isCard(part) && part.section === module.section && partsOn(part, parts).indexOf(module) !== -1; }).sort(function (a, b) { return a.layout.w * a.layout.h - b.layout.w * b.layout.h; })[0];
    if (!card || partsOn(card, parts).some(function (part) { return part.type !== 'flight-piece' || part.props.shows !== module.props.shows; })) return at;
    // (with the room round it that a card has, boxOf)
    const ratio = (Number(canvas && canvas.height) || 1080) / (Number(canvas && canvas.width) || 1920), box = card.layout, pad = Math.min(2, 0.09 * Math.min(box.w, box.h * ratio) + 0.4), side = Math.max(1.2, pad);
    return { x: box.x + side, y: box.y + pad / ratio, w: box.w - 2 * side, h: box.h - 2 * pad / ratio };
  }
  // (the yellow is for the minutes: what stands in their place is said in white, or
  // in dark where the minutes have the dark yellow of a pale ground)
  function plainInk(colour) { const at = TINTS['status-warn'].indexOf(String(colour || '').toLowerCase()); return at === -1 ? colour : ['#ffffff', '#0b2545'][at]; }
  function shownNow(module, context, parts, said) {
    const props = module.props || {}, all = parts || [module], index = all.indexOf(module);
    const as = function (shows, more) { const its = Object.assign({}, props, { shows: shows }, more); const part = Schema.ofAPart(props); if (!part) delete its.color; else if (props.shows === 'countdown') its.color = plainInk(its.color); delete its.only; return Object.assign({}, module, { type: 'flight-piece', props: its }, part ? { wasPart: true } : null); };
    if (module.type === 'flight-piece' && props.shows === 'logo' && wearsAirline(all, context.canvas)) {
      const row = flightOf(context, Schema.flightSide(context.family, props)), airline = row ? airlineFromFlight(row[0]) : null;
      const drawn = !airline || airlineArt(airline.code) || !!wordmarkOf(airline.code);
      return drawn || !airline.name ? module : as('airline', { fitBox: true, showLabel: false, weight: 900, plate: '', surface: props.plate === Schema.AIRLINE_COLOUR ? Schema.AIRLINE_COLOUR : '' });
    }
    if (props.instead !== true || context.family !== 'gids') return module;
    if (module.type === 'flight-piece' && props.shows === 'countdown') return (pieceFact('countdown', 'departures', context) || {}).value ? module : Object.assign(as(Schema.NO_MINUTES), { layout: cardPlace(module, all, context.canvas) });
    const photo = module.type === 'city-photo';
    if (!photo && !(module.type === 'flight-piece' && props.shows === 'aircraft') || !Flight) return module;
    if (photo ? cityPhotoOf(props, context) || coveredBy(module, index, all, context) : aircraftOfRow(flightOf(context, 'departures'), context).name) return module;
    // (nothing yet while somebody is asked which aeroplane it is)
    const row = flightOf(context, 'departures');
    if (!photo && row && !Flight.boardingKnown(row.facts && row.facts.board, context.airport && context.airport.iata || '')) return module;
    const there = said || all.map(partShows), beside = there.indexOf('status') !== -1;
    const other = STANDS_IN[photo ? 'photo' : 'aircraft'].find(function (shows) { return there.indexOf(shows) === -1 && hasToSay(shows, context, beside); });
    if (!other) return module;
    const its = as(other, photo ? { surface: 'glass' } : null);
    if (!photo && Schema.ofAPart(props)) its.layout = cardPlace(module, all, context.canvas);
    return other === Schema.NO_MINUTES && beside ? Object.assign(its, { saidBeside: true }) : its;
  }
  // All the parts of a screen as they are now. What stands in for one of them is
  // there for the next. And a word is said once: where the place of the minutes
  // says in large letters that the flight boards, or is late, the Status beside
  // it does not say it too (saidBeside: somebody else says the word).
  const SAID_LARGE = ['boarding', 'final', 'closed', 'delayed', 'cancelled'];
  function shownParts(parts, context) {
    const said = parts.map(partShows);
    const now = parts.map(function (module, index) {
      const its = shownNow(module, context, parts, said);
      if (its !== module) said[index] = its.props.shows;
      return its;
    });
    const large = context.family === 'gids' && now.some(function (module, index) { return module !== parts[index] && parts[index].props.shows === 'countdown'; }) && SAID_LARGE.indexOf((todoNow(context) || {}).name) !== -1;
    const all = !large ? now : now.map(function (module) { return module.type === 'flight-piece' && module.props.shows === 'status' ? Object.assign({}, module, { saidBeside: true }) : module; });
    const lists = Object.assign({}, context, { screenParts: all });
    return context.editing ? all : all.filter(function (module) { return !emptyGround(module, all, context) && !joinsNothing(module, context) && !pageUnsaid(module, lists); });
  }
  // v24323 - A piece of the flight with nothing to say has no ground (moduleHTML):
  // nor has one that was taken apart. Its box is there when a word of it is. (A
  // Colour box that staff put there themselves is always there.)
  // v24331 - a line between two steps of the flight (props.joins, 'boarding closes'):
  // there while both are
  function joinsNothing(module, context) {
    const from = module.type === 'box' && context.family === 'gids' && module.props && module.props.joins;
    if (!from) return false;
    const list = stepsNow(flightOf(context, 'departures'), context).list;
    return !from.split(' ').every(function (id) { return list.some(function (step) { return step.id === id; }); });
  }
  function isCard(module) { return module.type === 'box' && !!module.props && module.props.card === true; }
  function emptyGround(module, parts, context) {
    if (!isCard(module) || !module.section) return false;
    const on = partsOn(module, parts);
    return on.length > 0 && on.every(function (part) { return part.section === module.section && part.type === 'flight-piece' && Schema.ofAPart(part.props) && !isDrawn(part, context); });
  }
  // what stands on a box: in front of it, with its middle in it
  function partsOn(box, parts) {
    const at = box.layout || {}, mine = Number(box.order) || 0;
    return parts.filter(function (part) { const its = part.layout || {}, x = its.x + its.w / 2, y = its.y + its.h / 2; return part !== box && (Number(part.order) || 0) > mine && x > at.x && x < at.x + at.w && y > at.y && y < at.y + at.h; });
  }
  // (whichever of the two it is that stands there)
  function standInTurn(props, context) { return props.instead === true && context.family === 'gids' ? STANDS_IN.photo.map(function (shows) { return gatePieceTurn({ shows: shows }, context); }).join('|') : ''; }
  // What a piece shows by the clock alone ('' for one that does not turn): a
  // status and a countdown change on the minute, with no new list of flights.
  function pieceTurn(props, context) {
    if (isGatePiece(props, context)) return gatePieceTurn(props, context);
    if (['status', 'boarding', 'countdown'].indexOf(props.shows) !== -1) {
      const moment = momentOfRow(flightOf(context, Schema.flightSide(context.family, props)), context);
      return moment.name + moment.sign + (moment.boardTs || '') + (props.shows === 'countdown' ? ':' + minutesToBoard(moment, context) : '');
    }
    return props.shows === 'localtime' ? String(Math.floor(flightClock(context) / 60000)) : '';
  }

  // ── LOGOS (v24308) ──────────────────────────────────────────────────────
  // The logo of the airport, which fills in by itself, or the logo of the
  // company that runs the screens (props.whose, studio-schema.js LOGO_OWNERS):
  // one picture for the whole airport, chosen once, that the page hands over
  // (context.ownLogo: the live design brings it to a TV). A logo keeps its
  // shape in any box, at the side it is lined up on, and its own colours. For
  // one that cannot be read on the background staff may put a white or a dark
  // plate behind it (props.plate); nothing is behind it until they do.
  function plateOf(props) { return props && (props.plate === 'white' || props.plate === 'dark') ? props.plate : ''; }
  // (v24322: or a colour or a picture staff put there, behindNow)
  function credited(src) { return !!(City && src && City.creditOf(src)); }
  function plateClass(props, set) { return set ? ' has-plate' : plateOf(props) ? ' has-plate is-' + plateOf(props) : ''; }
  function plateStyle(set) { return set ? 'background:' + behindCSS(set, DARK_GROUND) + ';' : ''; }
  // The airport's logo as the boards choose it: the one of the design, else
  // the one of the airport's record, else the one its name stands for here.
  // null while the record is on its way: nothing is drawn for that moment,
  // rather than the name and then the logo.
  function airportLogo(context) {
    const iata = String(context.airport && context.airport.iata || '').toUpperCase();
    if (safePicture(context.brandLogo) || /^data:image\//.test(context.brandLogo || '')) return context.brandLogo;
    const kept = airportRecord(iata).logo, url = kept && typeof kept.url === 'string' && safePicture(kept.url) ? kept.url : '';
    if (url) return url;
    const asked = ckRecords[iata];
    if (asked && asked.asked && !asked.record && !asked.failed) return null;
    return ownValue(CK_AIRPORT_MARKS, iata) || '';
  }
  // v24310 - THE WHITE LOGO (props.white). The logo of the boards of an airport
  // may have a white one beside it, drawn by the same hand for a dark ground.
  // Staff who ask for it have it where the words on that ground are white, and
  // the one in its colours on a pale ground, where a white one would be lost.
  // On the colour of an airline it is the one that stands out more: the blue of
  // a logo sinks into orange or gold, where the words are dark and big.
  const MARK_BLUE = '#066fb6';
  function whiteStandsOut(module, context) {
    // (v24329: a box of one colour under it counts too, and so does a picture)
    const its = underOf(module, context, true), under = its.ground;
    if (its.picture && !under || (behindNow(module, context) || {}).picture) return true;   // (they see the picture, and asked for white)
    if (under) return ckContrast('#ffffff', under) >= ckContrast(MARK_BLUE, under);
    return !darkInk(pieceInk(context.screenGround, null));
  }
  const WHITE_MARKS = Object.freeze({ 'mark-CYQM-colour.svg': '/logos/airports/mark-CYQM-white.svg', 'mark-YSSY-colour.svg': '/logos/airports/mark-YSSY-white.svg' });
  function whiteLogo(src) { return ownValue(WHITE_MARKS, String(src || '').split(/[?#]/)[0].split('/').pop()) || ''; }
  function whiteFor(src, context, given) { return ownValue(context && context.kit && context.kit.whites || {}, src) || (given ? '' : whiteLogo(src)); }
  function logoContent(module, context) {
    // v24322 - another logo that staff chose for this one place (props.src)
    const props = module.props || {}, chosen = safePicture(props.src) ? props.src : '', own = props.whose === 'own', set = behindNow(module, context);
    // v24329 - the name of the airport in place of its logo (props.logoAs)
    let src = chosen || (own ? (safePicture(context.ownLogo) ? context.ownLogo : '') : props.logoAs === 'name' ? '' : airportLogo(context));
    // (the white one is that which the airport gave for this logo, or ours)
    if (src && props.white === true && (set || !plateOf(props)) && whiteStandsOut(module, context)) src = whiteFor(src, context, own || chosen) || src;
    if (src === null) return '';
    const align = props.align === 'left' || props.align === 'right' ? props.align : 'center';
    if (own && !src) {
      // where it stands, in the editor alone
      const place = context.editing && context.pieceNames && ownValue(context.pieceNames, 'own-logo');
      return place ? '<div class="fx-piece-none" data-fit data-fit-floor="0.2"><span>' + escapeHTML(place) + '</span></div>' : '';
    }
    // no logo of the airport, or one that does not come: its name, in its letters
    const plate = set ? '' : plateOf(props), ink = set && set.picture ? '#ffffff' : plate ? (plate === 'white' ? '#0b2545' : '#ffffff') : inkOf(module, context, pieceInk(context.screenGround, null), true);
    const name = own || chosen ? '' : '<span class="fx-company-name" data-fit data-fit-floor="0.2" lang="' + langOf(context) + '" dir="auto" style="font-family:' + escapeHTML(ckFont(context)) + ';color:' + ink + ';text-align:' + align + '">' + escapeHTML(airportSaid(context)) + '</span>';
    const img = src ? '<img src="' + escapeHTML(src) + '" alt="' + (own || chosen ? '' : escapeHTML(airportSaid(context))) + '" style="object-position:' + align + ' center" onerror="this.parentNode.classList.add(\'is-gone\')">' : '';
    const whose = set && credited(set.picture);
    return '<div class="fx-company' + (own || chosen ? ' is-own' : '') + plateClass(props, set) + (src ? '' : ' is-gone') + (whose ? ' has-credit' : '') + '"' + (set ? ' style="' + plateStyle(set) + '"' : '') + '>' + img + name +
      (whose ? photoCredit(set.picture, context) : '') + (chosen ? photoCredit(chosen, context, whose, true) : '') + '</div>';
  }

  // ── THE PHOTO OF THE CITY (v24308) ──────────────────────────────────────
  // Where the flight of the screen goes, or comes from: the picture the boards
  // keep of that city, by day or after dark (js/studio-city.js). With no
  // flight, once the list says so, the airport's own city, as at a gate with
  // no flight, and always where staff chose that one (props.here). A city with
  // no picture shows nothing. The page says whether it
  // is dark at a place (context.darkAt); without that it is day.
  function cityPhotoOf(props, context) {
    if (!City || context.family === 'checkin') return '';
    const own = !!props && props.here === true, row = own ? null : flightOf(context, Schema.flightSide(context.family, props));
    if (!row && !own && context.rowsPending) return '';
    const code = row ? row.facts && row.facts.code : context.airport && context.airport.iata;
    return City.photoOf(code, typeof context.darkAt === 'function' && context.darkAt(code) === true);
  }
  // All over the screen it is the ground of the words: a shade lies on it
  // then, or white words were lost in a bright sky (canvasHTML photoGround).
  function isWholeEarth(module) { const at = module.layout || {}; return module.type === 'earth-map' && at.w > 97 && at.h > 97; }
  function isWholePhoto(module) { const at = module.layout || {}; return module.type === 'city-photo' && at.w > 97 && at.h > 97; }
  // who took a photo of a city, where the licence asks for the name: in the
  // corner, small, as on the gate boards. Wherever that photo is shown: as the
  // piece of its own, as a picture staff chose, and behind another part.
  // (over: at the top of it, where the foot has something else. plain: on a dark
  // ground of its own, where the photo does not fill its place)
  function photoCredit(src, context, over, plain) {
    const who = City && src ? City.creditOf(src) : null;
    return who && Strings ? '<small class="fx-photo-credit' + (over ? ' is-over' : '') + (plain ? ' is-plain' : '') + '" dir="auto">' + Strings.fmt('photoCredit', langOf(context || {}), { WHO: '<bdi>' + escapeHTML(who.who) + '</bdi>', LIC: escapeHTML(who.lic), VER: escapeHTML(who.ver) }, true) + '</small>' : '';
  }
  function cityPhotoContent(module, context) {
    const props = module.props || {}, src = cityPhotoOf(props, context);
    if (!src) {
      const place = context.editing && context.pieceNames && ownValue(context.pieceNames, 'city-photo');
      return place ? '<div class="fx-piece-none" data-fit data-fit-floor="0.2"><span>' + escapeHTML(place) + '</span></div>' : '';
    }
    const radius = safeNumber(props.radius, 0, 20, 0), opacity = safeNumber(props.opacity, 5, 100, 100), credit = photoCredit(src, context);
    return '<div class="fx-image fx-city-photo' + (context.photoGround && isWholePhoto(module) ? ' is-ground' : '') + '" style="' + (radius ? 'border-radius:' + radius + 'cqw;' : '') + (opacity < 100 ? 'opacity:' + (opacity / 100) + ';' : '') + '">' +
      '<img src="' + escapeHTML(src) + '" alt="" style="object-fit:cover" onerror="this.parentNode.style.visibility=\'hidden\'">' + darker(props) + credit + '</div>';
  }

  // ── THE EARTH (v24317) ──────────────────────────────────────────────────
  // The planet of the boards as it is this minute, with the way of the flights
  // of the screen, in a place of any size. What is on it is written here, in
  // data-earth; js/studio-earth.js draws it (fitText, after every draw).
  const EARTH_GONE = ['stDeparted', 'stArrived', 'stLanded', 'stDiverted'];
  const EARTH_PLACES = 16;
  // where a code is: in the table of the Studio, else in the one the boards
  // have of every other place (js/earth-places.js; studio-earth.js brings it
  // where a screen needs it: far)
  function placeAt(code) {
    const own = page && page.AIRPORT_COORDS, more = page && page.FIDS_EARTH_PLACES, at = own && ownValue(own, code) || more && more.AT && ownValue(more.AT, code);
    return Array.isArray(at) && Number.isFinite(at[0]) && Number.isFinite(at[1]) ? [at[0], at[1]] : null;
  }
  function zoneAt(code) {
    const more = page && page.FIDS_EARTH_PLACES;
    return Flight && Flight.zoneOf(code) || more && more.zones && ownValue(more.zones, code) || '';
  }
  function earthPlaces(context, side, one) {
    // (one way: that of the flight of the screen, as every part of it speaks
    // of: landed, at a belt, while its bags come)
    const rows = one ? [flightOf(context, side)].filter(Boolean) : context.rows && context.rows[side] || [];
    const here = context.airport && context.airport.iata, now = flightClock(context), found = [];
    let next = null, far = false;
    rows.forEach(function (row) {
      const facts = row.facts || {}, written = String(row[1] == null ? '' : row[1]), coded = /\(([A-Z0-9]{3})\)$/.exec(written);
      const code = facts.code || coded && coded[1] || '', status = ownValue(STATUS_KEYS, row[4]) || '';
      const name = facts.city || written.replace(/\s*\([A-Z0-9]{3,4}\)$/, '').trim();
      if (!code || code === here || !name || name === '—' || /^[A-Z0-9]{3,4}$/.test(name) || status === 'stCancelled') return;
      const gone = EARTH_GONE.indexOf(status) !== -1 || side !== 'arrivals' && status === 'stEnRoute', board = facts.board || {}, at = board._revTs || board._sortTs || 0;
      // the next of a list: the first that is still to come by the clock, as
      // under the flights of the boards (fids-earth.js placesFrom)
      if (one || !gone && (!at || at >= now) && (!next || at && at < next.at)) next = { code: code, at: at };
      const place = placeAt(code);
      if (!place) { far = true; return; }
      const known = found.find(function (other) { return other.code === code; });
      if (known) { known.n += 1; known.done = known.done && gone; return; }
      found.push({ code: code, lat: place[0], lon: place[1], tz: zoneAt(code), name: name, names: [name], isNext: false, done: gone && !one, n: 1 });
    });
    found.forEach(function (place) { place.isNext = !!next && place.code === next.code; });
    // the next flight first, then the others to come, as the boards name them
    found.sort(function (a, b) { return b.isNext - a.isNext || a.done - b.done; });
    found.forEach(function (place, rank) { place.rank = rank; });
    return { list: found, far: far };
  }
  // the city of the airport itself, as its flights would name it ('' for none)
  function cityHere(code) {
    const Data = page && page.OrionStudioData, name = Data && typeof Data.cityName === 'function' ? Data.cityName(code) : '';
    return name && name !== code ? name : '';
  }
  function earthContent(module, context) {
    const props = module.props || {}, airport = context.airport || {}, here = placeAt(airport.iata), zone = pieceZone(context) || zoneAt(airport.iata);
    const radius = safeNumber(props.radius, 0, 20, 0), opacity = safeNumber(props.opacity, 5, 100, 100);
    const style = (radius ? 'border-radius:' + radius + 'cqw;' : '') + (opacity < 100 ? 'opacity:' + opacity / 100 : '');
    const more = !(page && page.FIDS_EARTH_PLACES);
    // (an airport nobody knows the place of: nothing on a TV)
    if (!here) return more ? '<div class="fx-earth" style="' + style + '" data-earth="{&quot;far&quot;:true}"></div>' : standsHere(context, 'earth-map');
    // all over the screen and under its other parts it is the planet alone:
    // they would cut its names. Unless staff chose what is on it
    const under = !!context.photoGround && isWholeEarth(module);
    const side = Schema.flightSide(context.family, props), route = Schema.earthRoute(context.family, props, under), one = route === 'one';
    const said = route === 'none' ? { list: [] } : earthPlaces(context, side, one), places = said.list, now = flightClock(context), at = Math.floor(now / 60000) * 60000;
    // (the flights have not come in yet: its ground, and not a view without them)
    if (route !== 'none' && context.rowsPending) return '<div class="fx-earth" aria-hidden="true" style="' + style + '"></div>';
    // its size on a screen of the boards (1920 across, 1080 upright), and how
    // much larger than there its names are: one route, and a place larger than
    // the floor of a board, are read from farther
    const canvas = context.canvas || {}, box = module.layout || {}, wide = !(canvas.height > canvas.width), part = (wide ? 1920 : 1080) / (canvas.width || 1920);
    const w = (Number(box.w) || 50) / 100 * (canvas.width || 1920) * part, h = (Number(box.h) || 40) / 100 * (canvas.height || 1080) * part * (Number(context.roomShare) || 1);
    const near = one ? Math.min(w / 700, h / 400, 2.2) : Math.min(h / 560, w / 1000, 1.8), zoom = Math.min(Math.max(near, 1), w / 400, h / 150);
    const W = Math.round(w / zoom), H = Math.round(h / zoom), times = {};
    if (zone) places.concat([{ tz: zone }]).forEach(function (place) { if (place.tz && times[place.tz] === undefined) times[place.tz] = pieceTime(now, place.tz, context); });
    const local = (dayThere(context) || {}).day || new Date(now).toISOString().slice(0, 10);
    const spec = { id: module.id, ap: airport.iata, here: here, zone: zone, side: side, one: one, W: W, H: H, at: at, day: local, month: Number(local.slice(5, 7)), places: places.slice(0, one ? 1 : 40), times: times,
      far: !!said.far && more, bare: route === 'none', soft: under, name: one ? cityHere(airport.iata) : '', cap: one ? 1 : Math.min(EARTH_PLACES, Math.max(5, Math.floor((H - 40) / 26))) };
    return '<div class="fx-earth" aria-hidden="true" style="' + style + '" data-earth="' + escapeHTML(JSON.stringify(spec)) + '"></div>';
  }

  // (v24330: the line beside the clock of a header in pieces has the colour of
  // the words beside it, as light as there, css .ck-bar)
  const INK_LINE = 0.42;
  // (foot: the band of an advert that was taken apart, straight at its top)
  function boxCorners(props) { const round = safeNumber(props.radius, 0, 20, 0) + 'cqw'; return props.foot === true ? '0 0 ' + round + ' ' + round : round; }
  // (on the colour of the airline the step the flight is at has a ring: the line
  // beside it stops there, css .is-on-brand .fx-step.is-now)
  function joinsHalf(module, context) {
    if (!module.props.joins || context.family !== 'gids' || !brandUnder(module, context)) return '';
    const ends = module.props.joins.split(' '), now = stepsNow(flightOf(context, 'departures'), context).list.find(function (step) { return step.is === 'now'; });
    const after = !!now && now.id === ends[0], before = !!now && now.id === ends[1], at = module.layout, shape = context.screenShape || {}, upright = at.h * (Number(shape.height) || 1080) > at.w * (Number(shape.width) || 1920), far = context.direction === 'rtl';
    if (!after && !before) return '';
    return 'clip-path:inset(' + (upright ? after ? '50% 0 0 0' : '0 0 50% 0' : after !== far ? '0 0 0 50%' : '0 50% 0 0') + ');';
  }
  // v24332 - the second colour of a Colour box: the first runs into it, from its
  // upper left corner down (the card of the weather has that)
  function runsInto(props) { return props.fill2 && /^#[0-9a-f]{6,8}$/i.test(props.fill2) && props.fill2 !== (props.fill || '#f9c20b') ? props.fill2 : ''; }
  // v24335 - a box in the colours of the airport, or of staff with a light in its
  // middle: the band of the flight list without what stands on it
  // (airlineBrandContent, bare), at the size of the box
  function bandOf(props, context) {
    const own = Schema.wearsTheAirport('box', props) ? '' : safeColor(props.fill, '#f9c20b').slice(0, 7), dark = own && ckMix(own, '#000000', 0.35);
    return own ? Colours.band([dark, own, own, dark]).concat('#ffffff') : ckBandStops(String(context.airport && context.airport.iata || '').toUpperCase(), '');
  }
  function airportBox(module, context) {
    const props = module.props, band = Object.assign({}, module, { type: 'airline-brand', props: { bare: true, four: Schema.wearsTheAirport('box', props) ? null : bandOf(props, context), showTitle: false, showClock: false, showDate: false, showCounters: false } });
    return '<div class="fx-boxfill is-airports" style="opacity:' + safeNumber(props.opacity, 5, 100, 100) / 100 + ';border-radius:' + boxCorners(props) + '">' +
      airlineBrandContent(band, Object.assign({}, context, { checkin: Object.assign({}, context.checkin, { airline: null }) })) + '</div>';
  }
  // what is under a part that stands on it: the light in its middle (upright: at
  // its head), else the colour of that side
  function airportUnder(other, at, context) {
    const over = other.layout, four = bandOf(other.props, context), x = (at.x + at.w / 2 - over.x) / over.w, shape = context.canvas || { width: 1920, height: 1080 };
    return over.w * shape.width / (over.h * shape.height) < 4 ? (x < 0.35 ? four[4] : four[3]) : x > 0.38 && x < 0.62 ? four[4] : x < 0.5 ? four[0] : four[3];
  }
  function boxBlockContent(module, context) {
    if (Schema.isBand(module.type, module.props) && !behindNow(module, context)) return airportBox(module, context);
    const props = module.props, inked = props.fillFrom === Schema.INK_COLOUR, fill = inked ? 'currentColor' : brandBox(module, context) || safeColor(props.fill, '#f9c20b'), set = behindNow(module, context);
    const card = !set && isDeskCard(module, context), more = runsInto(props);
    const style = (card ? ckVars(context) : 'background:' + (set ? behindCSS(set, fill) : more && !inked ? 'linear-gradient(160deg,' + fill + ',' + more + ' 72%)' : fill) + ';') +
      'opacity:' + (safeNumber(props.opacity, 5, 100, 100) / 100 * (inked ? INK_LINE : 1)) + ';' +
      (inked ? 'color:' + inkOf(module, context, '#ffffff', true) + ';' : '') +
      'border-radius:' + boxCorners(props) + ';' +
      (safeNumber(props.skew, -45, 45, 0) !== 0 ? 'transform:skewX(' + safeNumber(props.skew, -45, 45, 0) + 'deg);' : '') + joinsHalf(module, context);
    return '<div class="fx-boxfill' + (card ? ' ck-desk-card' : '') + (props.lean === true ? ' is-leaned' : '') + '"' + (inked ? ' data-ink-head' : '') + ' style="' + style + '"></div>' + (set ? photoCredit(set.picture, context) : '');
  }

  function imageBlockContent(module, context) {
    const props = module.props;
    // the hint is the editor's; a screen shows nothing where no picture is
    if (!props.src) return context && context.editing ? '<div class="mod-placeholder">Pick a picture</div>' : '';
    // (over several TVs it fills them: whole, it would stand in the middle one)
    const spread = spreadOf(props, context), fit = spread || props.fit === 'cover' ? 'cover' : 'contain';
    // v24238 — corner radius and opacity, as the box block has (the retired
    // Template Designer's picture had both)
    const radius = safeNumber(props.radius, 0, 20, 0);
    const opacity = safeNumber(props.opacity, 5, 100, 100);
    const dark = fit === 'cover' ? darker(props) : '';
    return '<div class="fx-image" style="' + (spread || dark ? 'position:relative;' : '') + 'background:' + safeColor(props.bg, '#00000000').replace('#00000000', 'transparent') +
      (radius && !spread ? ';border-radius:' + radius + 'cqw' : '') + (opacity < 100 ? ';opacity:' + (opacity / 100) : '') + '">' +
      '<img src="' + escapeHTML(props.src) + '" alt="" style="object-fit:' + fit + (fit === 'cover' ? placeIn(props, context) : '') + spread + '">' + dark + photoCredit(props.src, context) + '</div>';
  }

  function fullSize(high) { return Math.min(Schema.lettersMost(), Math.max(1, high)).toFixed(3); }
  function clockBlockContent(module, context) {
    if (context.family === 'checkin') return ckClockCard(module, context);
    const props = module.props;
    const size = safeNumber(props.size, 1, Schema.lettersMost(), 3.2), full = Schema.fillsFull('clock', props);
    // (v24333: its date in two languages at once, and its time the way of the first)
    const way = Schema.bothOf('clock', props, context.family), pair = way ? pairLangs(context) : [], days = pair.length > 1 ? inPair(context, pair, function (its) { const said = its.clock && its.clock.date || ''; return said.charAt(0).toUpperCase() + said.slice(1); }) : [];
    if (pair.length) context = pairIn(context, pair[0]);
    ckFace = ckFaceWidth(context);
    // (as large as the date is drawn under the time)
    const under = props.dateShare ? Math.max(1, size * safeNumber(props.dateShare, 0.1, 1, 0.36)) : 2200 / (Number((context.screenShape || {}).width) || 1920);
    // (the letters of a date stand a tenth of their size from each other, and it is
    // not made smaller to stand side by side: css .fx-clockblock small)
    const long = days.length > 1 ? ckTogether(days) + days.reduce(function (sum, half) { return sum + 0.1 * half.text.length; }, 0) : 0;
    // (one that fills its box: the way in which its time is the largest)
    const largest = function (two) {
      const at = boxOf(module, context), wide = days.map(function (half) { return ckEms(half.text) + 0.1 * half.text.length; }), row = at.h < 4.5 && at.w > 5 * at.h, hour = ckEms(context.clock.time);
      const need = two === 'under' ? Math.max.apply(null, wide) : wide.reduce(function (sum, one) { return sum + one; }, 0) + 0.95, many = two === 'under' ? 2 : 1;
      for (let time = at.h; time > 1; time *= 0.95) {
        const day = Math.max((row ? 0.5 : 0.3) * time, 1);
        if (row ? (hour + 0.45) * time + need * day <= at.w && many * day <= at.h : hour * time <= at.w && need * day <= at.w && time + (0.35 + many) * day <= at.h) return time;
      }
      return 0;
    };
    const lay = days.length < 2 ? '' : full ? way !== 'side' ? way : props.showTime === false ? pairWay(way, days, boxOf(module, context).h / 1.05, boxOf(module, context).w, { high: boxOf(module, context).h, airy: 0.1 }) : largest('side') >= Math.max(1, 0.95 * largest('under')) ? 'side' : 'under' : way === 'side' && long * (props.showTime === false ? size : under) > boxOf(module, context).w ? 'under' : way, today = lay ? pairHTML(days, lay) : escapeHTML(context.clock.date), lines = lay === 'under' ? 2 : 1;
    // v24328 - at the right of its place, until staff line it up; its letters
    // their own. (A clock made before can have an `align` or a `weight` that was
    // never drawn: these have names of their own, and it stays as it was.)
    const to = ({ left: 'flex-start', center: 'center' })[props.lineUp], thick = props.thick ? 'font-weight:' + safeNumber(props.thick, 300, 900, 800) + ';' : '';
    const letters = (lay ? 'direction:' + bothWay(context) + ';' : '') + (context.ownOnly || context.partFont ? 'font-family:' + escapeHTML(ckFont(context)) + ';' : '') + (to ? 'align-items:' + to + ';text-align:' + props.lineUp + ';' : full ? 'text-align:end;' : '');
    const box = boxOf(module, context), room = box.h;
    // v24323 - the date alone, a part of its own: in its own size and colour
    if (props.showTime === false) return '<div class="fx-clockblock" style="' + letters + 'color:' + inkOf(module, context, safeColor(props.color, '#9db4cf')) + '"><small data-fit' + (full ? ' data-fit-full' : '') + ' style="margin:0;color:inherit;' + thick + 'font-size:' + (full ? fullSize(room / 1.05 / lines) + (box.w > 2.5 * room / lines ? 'cqw;white-space:nowrap' : 'cqw') : size + 'cqw') + '">' + today + '</small></div>';
    const date = props.showDate === false ? '' : '<small>' + today + '</small>';
    // v24238 — a 24-hour clock on any language when staff choose it (the
    // retired Template Designer's 12/24 choice); otherwise the language on
    // screen decides, as on the boards (5:35pm in English, 17:35 in the rest)
    const time = props.clock24 === true && context.clock.time24 ? context.clock.time24 : context.clock.time;
    // (inside a line round it, or in letters of its own, both are as large as
    // there is room for: css, the date is 22 px of the screen, with a third of
    // that over it)
    // (props.dateShare: the date as high as that part of the time, once its
    // letters were given a height or pulled, never under 19 px of the screen
    // while there is room)
    const share = date && props.dateShare ? safeNumber(props.dateShare, 0.1, 1, 0.36) : 0, own = !!(context.partFont || props.thick || props.lineUp || props.dateColor || share || lay);
    const day = share ? Math.max(1, size * share) : 2200 / (Number((context.screenShape || {}).width) || 1920), high = size + (date ? (0.35 + lines) * day : 0), less = (lineOf(module, context).line || own) && high > room ? room / high : 1;
    // (the date in a colour of its own, where staff gave it one)
    const its = (ckRgb(props.dateColor) ? 'color:' + inkOf(module, context, props.dateColor) + ';' : brandUnder(module, context) ? 'color:inherit;' : '') + (less < 1 || share ? 'font-size:' + (day * less).toFixed(3) + 'cqw' : '') + (share ? ';white-space:nowrap' : '');
    // (a low and wide place: the date beside the time, or it is too small to read)
    const beside = full && !!date && room < 4.5 && box.w > 5 * room;
    if (full) return '<div class="fx-clockblock" data-fit data-fit-full style="' + letters + 'color:' + inkOf(module, context, safeColor(props.color, '#ffffff')) + ';overflow:hidden;' + (beside ? 'flex-direction:row;align-items:center;justify-content:' + (to || 'flex-end') + ';gap:.45em;' : '') + 'font-size:' + fullSize(room / (date && !beside ? 1.2 + 0.3 * (lines - 1) : 1.02)) + 'cqw"><b style="white-space:nowrap;font-size:1em;' + thick + '">' + escapeHTML(time) + '</b>' + date.replace('<small>', '<small style="' + its.replace(/font-size:[^;]*;?/, '') + 'white-space:nowrap;' + (beside ? 'margin:0;font-size:max(.5em,1cqw)">' : 'font-size:max(.3em,1cqw)">')) + '</div>';
    return '<div class="fx-clockblock" style="' + letters + 'color:' + inkOf(module, context, safeColor(props.color, '#ffffff')) + '"><b data-fit style="' + thick + 'font-size:' + (less < 1 ? (size * less).toFixed(3) : size) + 'cqw">' + escapeHTML(time) + '</b>' + (its ? date.replace('<small>', '<small' + (share ? ' data-fit data-fit-floor="' + Math.min(0.5, 0.6 / (day * less)).toFixed(3) + '"' : '') + ' style="' + its.replace(/^;|;$/g, '') + '">') : date) + '</div>';
  }

  // ── WORDS STAFF TYPE (v24237) ───────────────────────────────────────────
  // A word a passenger reads that staff typed (a headline, a message, a
  // text block) is a map of the board languages, { en, fr, ... }, and the
  // canvas shows the one for the language on screen. The Studio and the
  // server ask for the languages the screen shows (languagesOf) before a
  // design goes on a TV. Its airport or its TV can have others by then: the
  // words are shown in the languages they have, marked as such, and never an
  // empty place. A plain string, from a design made before, says no language:
  // the editor shows it, a TV (context.strictWords) never does.
  const WORD_PROPS = Object.freeze({
    text: ['text'],
    advertisement: ['headline', 'body'],
    'airport-header': ['title', 'brandName'],
    weather: ['ticker'],
    'boarding-state': ['body'],
    'queue-guidance': ['body'],
    'oversize-message': ['title', 'body'],
    'passenger-message': ['title', 'body'],
    'airline-brand': ['counters'],
    'head-piece': ['counters']
  });

  function wayOf(lang) { return Strings && Strings.META[lang] && Strings.META[lang].dir === 'rtl' ? 'rtl' : 'ltr'; }
  // the languages a word was typed in
  function typedLangs(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    return (Strings ? Strings.LANGS : Object.keys(value)).filter(function (lang) { return typeof value[lang] === 'string' && value[lang]; });
  }
  // those of the screen that they were typed in, else two they have
  function spokenOf(typed, screen, context) {
    const here = screen.filter(function (lang) { return typed.indexOf(lang) !== -1; });
    if (here.length || !Strings || !typed.length) return here.length ? here : typed;
    return Strings.pairLangs(typed, context && context.airport && context.airport.iata);
  }
  // Which language a word is shown in: the one on screen, else one it has. A
  // screen that turns through several it lacks (context.turns) takes the ones
  // it has in turn.
  function spokenIn(value, context) {
    const lang = langOf(context), typed = typedLangs(value);
    if (!typed.length || typed.indexOf(lang) !== -1) return typed.length ? lang : '';
    const turns = context && Array.isArray(context.turns) && context.turns.length ? context.turns : [lang];
    const spoken = spokenOf(typed, turns, context);
    const lacking = turns.filter(function (code) { return typed.indexOf(code) === -1; });
    return spoken[Math.max(0, lacking.indexOf(lang)) % spoken.length];
  }
  function wordsFor(value, context) {
    if (typeof value === 'string') return context && context.strictWords ? '' : value;
    const lang = spokenIn(value, context);
    return lang ? value[lang] : '';
  }
  // what staff typed, its tokens filled in; in another language than the rest
  // of the screen it says which, and reads the way that one is written
  function typed(module, key, context) {
    const lang = module.spoken && module.spoken[key];
    if (!lang) return resolveTokens(module.props[key], context);
    return '<span class="bs-h" lang="' + lang + '" dir="' + wayOf(lang) + '">' + resolveTokens(module.props[key], ckIn(context, lang)) + '</span>';
  }

  function withWords(module, context) {
    const keys = WORD_PROPS[module.type];
    const props = module.props || {};
    if (!keys || !keys.some(function (key) { return props[key] !== undefined; })) return module;
    const shown = Object.assign({}, props), spoken = {};
    keys.forEach(function (key) {
      if (props[key] === undefined) return;
      const lang = spokenIn(props[key], context);
      shown[key] = wordsFor(props[key], context);
      if (lang && lang !== langOf(context)) spoken[key] = lang;
    });
    return Object.assign({}, module, { props: shown, spoken: spoken });
  }

  function moduleContent(module, context) {
    const given = module;
    module = withWords(module, context || {});
    switch (module.type) {
      case 'text': return textBlockContent(module, context, given);
      case 'box': return boxBlockContent(module, context);
      case 'image': return imageBlockContent(module, context);
      case 'clock': return clockBlockContent(module, context);
      case 'flight-piece': return flightPieceContent(module, context);
      case 'logo': return logoContent(module, context);
      case 'sign': return signContent(module, context);
      case 'city-photo': return cityPhotoContent(module, context);
      case 'earth-map': return earthContent(module, context);
      case 'checkin-steps': return deskStepsContent(module, context);
      case 'airport-header': return headerContent(module, context);
      case 'flight-table': case 'claim-table': return tableContent(module, context);
      case 'advertisement': return advertisementContent(module, context);
      case 'weather': return weatherFooterContent(module, context);
      case 'destination-weather': return destinationWeatherContent(module, context);
      case 'gate-flight': return gateFlightContent(module, context);
      case 'boarding-state': return boardingStateContent(module, context);
      case 'belt-hero': return claimHeroContent(module, context);
      case 'oversize-message': return messageContent(module, context, 'oversizeTitle', 'oversizeBody');
      case 'passenger-message': return passengerMessageContent(given, context);
      case 'airline-brand': return airlineBrandContent(given, context);
      case 'head-piece': return headPieceContent(given, context);
      case 'flight-assignment': return flightAssignmentContent(given, context);
      case 'counter-status': return counterStatusContent(given, context);
      case 'queue-guidance': return queueGuidanceContent(given, context);
      // a part of a kind that is gone (the baggage office) draws nothing
      default: return '';
    }
  }

  function effectiveModules(documentModel, sceneId) {
    const scene = (documentModel.scenes || []).find(function (item) { return item.id === sceneId; });
    const overrides = scene && scene.overrides || {};
    return (documentModel.modules || []).map(function (module) {
      const override = overrides[module.id];
      if (!override) return module;
      const merged = Object.assign({}, module);
      if (typeof override.enabled === 'boolean') merged.enabled = override.enabled;
      if (override.layout) merged.layout = override.layout;
      if (override.props) merged.props = Object.assign({}, module.props, override.props);
      return merged;
    });
  }

  function minutesInWindow(minutes, from, to) {
    function toMinutes(value) {
      const parts = String(value || '').split(':');
      return Number(parts[0]) * 60 + Number(parts[1]);
    }
    const start = toMinutes(from);
    const end = toMinutes(to);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
    if (start === end) return false;
    if (start < end) return minutes >= start && minutes < end;
    return minutes >= start || minutes < end;
  }

  function sceneRuleMatches(rule, context) {
    if (!rule || rule.kind === 'none' || !rule.kind) return false;
    if (rule.kind === 'time') {
      const minutes = context.clock && context.clock.minutes;
      if (!Number.isFinite(minutes)) return false;
      return minutesInWindow(minutes, rule.from, rule.to);
    }
    if (rule.kind !== 'data') return false;
    const departures = context.rows && context.rows.departures || [];
    const arrivals = context.rows && context.rows.arrivals || [];
    switch (rule.condition) {
      case 'any-boarding': return departures.some(function (row) { return row[4] === 'Boarding'; });
      case 'any-delayed': return departures.some(function (row) { return row[4] === 'Delayed'; });
      case 'any-cancelled': return departures.some(function (row) { return row[4] === 'Cancelled'; });
      case 'no-flights': return departures.length === 0;
      case 'arrivals-active': return arrivals.length > 0;
      default: return flightRuleMatches(rule.condition, context);
    }
  }
  // v24307 - the rules of ONE flight: the one of a gate screen, or of a belt
  // screen. Only one moment is true at a time (js/studio-flight.js MOMENTS says
  // which stands before which), so of these rules one matches; "the last one of
  // the gate" can be true beside it. "No flight" is
  // said of a list that has come in, never of one that is waited for or could
  // not be read (listsRead: whether each of the two was read well lately; the
  // other one coming in proves nothing).
  function flightRuleMatches(condition, context) {
    const known = !context.rowsPending && (context.listsRead ? context.listsRead[Schema.flightSide(context.family)] === true : !context.feedDown);
    if (context.family === 'gids' && /^gate-/.test(condition)) {
      // (nothing leaves from the gate after the flight on the screen: its list
      // "Later at this gate" is empty, and the rest can have its place)
      if (condition === 'gate-last') return known && !!flightOf(context, 'departures') && !laterRows(context).length;
      // (cancelled, or late with nobody knowing until when)
      if (condition === 'gate-no-boarding') { const now = momentOfRow(flightOf(context, 'departures'), context); return now.name === 'cancelled' || now.noTime === true; }
      const moment = gateMoment(context);
      return 'gate-' + moment === condition && (moment !== 'none' || known);
    }
    if (context.family === 'bids') {
      const row = flightOf(context, 'arrivals');
      if (condition === 'belt-bags') return !!row && ['stLanded', 'stArrived'].indexOf(ownValue(STATUS_KEYS, row[4])) !== -1;
      if (condition === 'belt-none') return !row && known;
    }
    return false;
  }

  // WHICH LOOK WINS WHEN TWO RULES ARE TRUE (a time of the day and a moment of
  // the flight, or two looks for the same moment): the one with the highest
  // priority, which is the lowest one in the list of the editor; of two with
  // the same number, the first of the design. The page gives the kind of
  // screen with its rows; the design says it where the page did not.
  function evaluateStateRules(documentModel, given) {
    const context = Object.assign({ family: documentModel.family, airport: documentModel.airport }, given);
    const matches = (documentModel.scenes || []).filter(function (scene) {
      return scene.id !== 'default' && sceneRuleMatches(scene.rule, context);
    });
    if (!matches.length) return 'default';
    matches.sort(function (a, b) { return (b.priority || 0) - (a.priority || 0); });
    return matches[0].id;
  }

  function handlesHTML(corners) {
    return (corners || ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']).map(function (direction) {
      return '<i class="cm-handle cm-' + direction + '" data-handle="' + direction + '"></i>';
    }).join('');
  }

  function placeOf(module) {
    const layout = module.layout || { x: 30, y: 30, w: 40, h: 30 };
    return 'left:' + layout.x + '%;top:' + layout.y + '%;width:' + layout.w + '%;height:' + layout.h + '%;';
  }

  function moduleHTML(module, context) {
    context = wearing(context);
    const face = Schema.fontOf(module.type, module.props);
    if (face) context = Object.assign({}, context, { partFont: face });
    if (module.type === 'text') context = Object.assign({}, context, { textAt: module.layout });
    const selected = context.editing && context.selectedId === module.id;
    const entrance = entranceOf(module, context);
    const style = placeOf(module) + 'z-index:' + (10 + (module.order || 0)) + ';' + entrance.style;
    const content = moduleContent(module, context);
    // (a piece of the flight with nothing to say has no ground either)
    const says = content && content.indexOf('fx-piece-none') === -1, badge = module.type === 'flight-piece' && module.props.shows === 'logo', set = says && ['box', 'logo'].indexOf(module.type) === -1 && !badge ? behindNow(module, context) : null;
    // (behind a list: seen between its rows, which have no room round them)
    const list = !!set && Schema.rowAlways(module.type).length > 0 && !onlyLater(module.props, context), through = list ? rowGrounds({}, set) : null;
    const ground = list ? ' has-behind' : set ? ' mod-surface-own' : module.type === 'text' || module.type === 'clock' || module.type === 'head-piece' && says || (module.type === 'flight-piece' || onlyLater(module.props, context) && module.type === 'flight-table') && content && content.indexOf('fx-piece-none') === -1 ? surfaceClass(module, context) : '';
    const own = set ? (pageLeans(module) ? '--ground:' : 'background:') + behindCSS(set, DARK_GROUND) + ';' + (through ? '--row:' + through[0].css + ';--row-next:' + through[1].css + ';' : '') : ground === ' mod-surface-own' ? 'background:' + context.airlineGround + ';' : '';
    // the letters of the airport, on the parts that bring none of their own
    const letters = (context.ownOnly || context.partFont) && LISTS_AND_ADS.indexOf(module.type) !== -1 ? 'font-family:' + escapeHTML(ckFont(context)) + ';' : '';
    const line = says ? lineOn(module, context, !!ground) : null;
    return '<div class="canvas-module' + (selected ? ' is-selected' : '') + (thinBox(module) ? ' is-thin' : '') + (set && pageLeans(module) ? ' is-leaned' : '') + ground + (set && credited(set.picture) ? ' has-credit' : '') + entrance.name + '" data-module-id="' + escapeHTML(module.id) + '" data-module-type="' + escapeHTML(module.type) + '" style="' + style + own + letters + (line ? line.corner : '') + '">' +
      content + (set || says && badge && behindNow(module, context) ? photoCredit(behindNow(module, context).picture, context) : '') + (line ? line.html : '') + '</div>';
  }
  // ... and how it is drawn. It lies over the part: a picture, a box and a list
  // stay as they are, and words and logos have room inside it. Its corners are
  // those of the part. (ground: something is seen behind the words)
  function lineOn(module, context, ground) {
    const props = module.props || {}, type = module.type, its = Schema.frameOf(type, props) || {}, ring = lineOf(module, context), line = ring.line;
    const spread = ['image', 'advertisement'].indexOf(type) !== -1 ? spreadOf(props, context) : '', part = context.part, skew = type === 'box' ? safeNumber(props.skew, -45, 45, 0) : 0;
    const round = Schema.FRAME.rounded.indexOf(type) !== -1 ? safeNumber(props.radius, 0, 20, 0) : its.round, over = linedOver(module, context);
    if (!Object.keys(its).length && !(spread && round)) return null;
    // (words on nothing have no corners to see: they would only be cut by them)
    const plate = plated(module, context);
    const bare = !over && !ground && !plate && !line && (type === 'flight-table' || Schema.BEHIND.types.indexOf(type) !== -1);
    // (a picture over the TVs of a row: one line and the corners of all of it, none where two of them meet)
    const corner = spread ? 'border-radius:0;' + (round ? 'clip-path:inset(0 ' + (part.at - part.of) * 100 + '% 0 ' + (1 - part.at) * 100 + '% round ' + round + 'cqw);' : '') : round === undefined || bare ? '' : 'border-radius:' + (type === 'box' ? boxCorners(props) : round + 'cqw') + ';' + (plate ? '--plate-corner:' + round + 'cqw;' : '');
    const inside = plate && line ? '--plate-room:' + Math.round(line * 150) / 100 + 'cqw;' : '';
    // (what the slant of a box takes past its place is cut there: the line goes
    // along that side too, and round its corners)
    const sides = skew ? '<i style="border-color:' + its.colour + ';border-width:' + line + 'cqw;inset:-' + line + 'cqw;transform:skewX(' + -skew + 'deg)"></i>' : '';
    // (the name of who took a photo in it stands inside the line, clear of the
    // corner and of the slant; under words it has a line of its own)
    const set = Schema.BEHIND.types.indexOf(type) !== -1 ? behindNow(module, context) : null, named = !!set && credited(set.picture), photo = type === 'image' ? props.src : type === 'city-photo' ? cityPhotoOf(props, context) : '', at = module.layout || {}, shape = context.screenShape || {};
    const lean = skew < 0 ? Math.tan(-skew * Math.PI / 180) * (Number(at.h) || 30) * (Number(shape.height) || 1080) / (Number(shape.width) || 1920) / 2 : 0, clear = Math.round((line + 0.3 * (round || 0)) * 100) / 100, more = creditMore(module, context);
    const credit = clear && (named || credited(photo)) ? '--credit-in:' + clear + 'cqw;' + (lean ? '--credit-lean:' + lean.toFixed(2) + 'cqw;' : '') : '';
    return {
      corner: corner + inside + credit + (ring.top ? 'padding:' + ring.top + 'cqw ' + ring.side + 'cqw' + (named && !plate ? ' calc(' + Math.round((ring.top + more) * 100) / 100 + 'cqw + 30 * var(--dp))' : '') + ';' : ''),
      html: line ? '<i class="cm-line" style="border:' + line + 'cqw solid ' + its.colour + (skew ? ';transform:skewX(' + skew + 'deg)' : '') + spread + (spread && round ? ';border-radius:' + round + 'cqw' : '') + '">' + sides + '</i>' : ''
    };
  }

  // v24278 — THE FRAME OF WHAT IS PICKED: its line and its handles, above the
  // whole picture. What is picked stays where it is, in front of or behind
  // the others: it was drawn over everything while picked, so "Put behind"
  // showed nothing, and a big part hid the words that stand on it. The line
  // moves it too, for a part that is under another one.
  function frameHTML(module, corners) {
    return '<div class="cm-frame" data-frame="' + escapeHTML(module.id) + '" style="' + placeOf(module) + '">' +
      ['n', 'e', 's', 'w'].map(function (side) { return '<i class="cm-edge cm-edge-' + side + '"></i>'; }).join('') + handlesHTML(corners) + '</div>';
  }
  // v24308 - THINGS KEPT TOGETHER, IN THE EDITOR ALONE (studio.js marksNow).
  // While they are chosen each has a clear line round it; the section that is
  // picked has one frame round all of it, pulled by its corners (it grows as
  // one), and a thin line round each thing in it.
  function marksHTML(modules, marks) {
    if (!marks) return '';
    return modules.filter(function (module) { return marks.ids.indexOf(module.id) !== -1; }).map(function (module) {
      return '<i class="cm-mark' + (marks.chosen ? ' is-chosen' : '') + '" data-mark="' + escapeHTML(module.id) + '" style="' + placeOf(module) + '"></i>';
    }).join('') + (marks.frame ? frameHTML(marks.frame, ['nw', 'ne', 'se', 'sw']) : '');
  }

  // v24278 — HOW A PART COMES ON ("Comes on" in its panel): it fades in or
  // slides up when the screen starts, and when a state switches it on. The page keeps
  // since when each part is on (partsSince) from one picture to the next, so
  // a picture drawn again while a part comes on goes on from where it was,
  // and a new language or a changed flight moves nothing.
  const ENTRANCES = Object.freeze({ fade: 'cm-in-fade', slide: 'cm-in-slide' });
  const ENTRANCE_MS = 800;
  function entranceOf(module, context) {
    const none = { name: '', style: '' };
    const props = module.props || {};
    const since = context.since && Object.prototype.hasOwnProperty.call(context.since, module.id) ? context.since[module.id] : null;
    if (since === null || !Object.prototype.hasOwnProperty.call(ENTRANCES, props.entrance)) return none;
    const lasts = Math.min(3000, Math.max(200, Number(props.entranceMs) || ENTRANCE_MS));
    const gone = Math.round((context.nowMs || 0) - since);
    if (!(gone >= 0 && gone < lasts)) return none;
    return { name: ' ' + ENTRANCES[props.entrance], style: 'animation-duration:' + lasts + 'ms;animation-delay:-' + gone + 'ms;' };
  }
  function partsSince(was, documentModel, scene, nowMs) {
    const now = {};
    effectiveModules(documentModel, scene).forEach(function (module) {
      if (module.enabled === false) return;
      now[module.id] = was && Object.prototype.hasOwnProperty.call(was, module.id) ? was[module.id] : nowMs;
    });
    return now;
  }

  function emergencyOverlayHTML(context) {
    // v23970 — the passenger's words from the store; the operator's notes
    // (every display taken over, paging active) are for the Studio, not the
    // screen.
    return '<div class="cm-emergency"><div><small>' + escapeHTML(TU('emergencyTitle', context)) + '</small><h1>' + escapeHTML(T('followStaff', context)) + '</h1><p>' +
      escapeHTML(airportSaid(context)) + '</p></div></div>';
  }

  // v24238 — THE CANVAS BACKGROUND: a colour and a picture under every
  // module (the retired Template Designer's background, with its cover,
  // contain, centre and tile). Nothing is drawn when neither is set, so a
  // design made before keeps the look of the page it plays on.
  const BACKDROP_FITS = Object.freeze({
    cover: 'background-size:cover;background-repeat:no-repeat',
    contain: 'background-size:contain;background-repeat:no-repeat',
    center: 'background-size:auto;background-repeat:no-repeat',
    tile: 'background-size:auto;background-repeat:repeat'
  });
  function backdropHTML(canvas, context) {
    const source = canvas && typeof canvas === 'object' ? canvas : {};
    const colour = /^#[0-9a-fA-F]{3,8}$/.test(String(source.background || '')) ? source.background : '';
    const picture = safePicture(source.backgroundImage) ? source.backgroundImage : '';
    if (!colour && !picture) return '';
    const fit = Object.prototype.hasOwnProperty.call(BACKDROP_FITS, source.backgroundFit) ? source.backgroundFit : 'cover';
    // (v24325: which part of it shows, and how dark it is made)
    const shade = Schema.shadeOf(source.backgroundShade), dark = shade ? 'linear-gradient(' + darkOn(shade) + ',' + darkOn(shade) + '),' : '';
    const at = Schema.BEHIND.focus.indexOf(source.backgroundFocus) > -1 && source.backgroundFocus !== 'c' ? BEHIND_AT[source.backgroundFocus] : 'center';
    return '<div class="cm-backdrop" aria-hidden="true" style="position:absolute;inset:0;z-index:0;pointer-events:none;' +
      (colour ? 'background-color:' + colour + ';' : '') +
      (picture ? 'background-image:' + dark + 'url(&quot;' + escapeHTML(picture) + '&quot;);background-position:' + at + ';' + BACKDROP_FITS[fit] + ';' : '') + '">' + (context ? photoCredit(picture, context) : '') + '</div>';
  }

  // ── WHAT A GATE ALWAYS SAYS (v24308) ────────────────────────────────────
  // A gate screen built from pieces shows what staff put on it. Three things
  // a passenger at the door must not miss are said even so, in a band at the
  // foot of the picture: the final call and a cancelled flight, unless a part
  // of the screen says it already, and a flight that has moved to another
  // gate, always, for as long as the gate boards keep their notice
  // (js/studio-flight.js movedFrom; the page hands the moves over,
  // context.gateMoves). The words are those of the gate boards, in the
  // language on screen. It is no part of the design: nobody can take it off.
  // The ready gate designs of before are drawn as they were.
  // (v24332: and an older screen whose ready part that said it was taken apart)
  function saysAlways(documentModel) { return documentModel.family === 'gids' && (Schema.madeFromEmpty(documentModel) || !!documentModel.canvas && documentModel.canvas.always === true); }
  // the shape of the band: how much of the picture it takes, from the foot up
  function bandShape(canvas) {
    const wide = Number(canvas && canvas.width) || 1920, high = Number(canvas && canvas.height) || 1080, tall = high > wide;
    return { tall: tall, part: Math.min(45, (tall ? 330 / 1080 : 190 / 1920) * wide / high * 100) };
  }
  // whether a part of the screen tells it: a Status piece, or a ready part
  // that prints the word of the row, on the picture and not under something
  // that hides it. A list of flights does not count: it is small, and the
  // flight can be on its next page.
  function partSays(name, modules, context) {
    const row = flightOf(context, 'departures'), word = row && momentOfRow(row, context).name;
    const shown = modules.filter(function (module) { return module.enabled !== false; }), order = function (module) { return Number(module.order) || 0; };
    const seen = Object.assign({}, context, { airlineGround: airlineColour(context), airlineBright: airlineBright(context), screenParts: shown.slice().sort(function (a, b) { return order(a) - order(b); }) });
    const box = function (module) { return Object.assign({ x: 30, y: 30, w: 40, h: 30 }, module.layout); };
    const hides = function (module) {
      const props = module.props || {};
      // (v24322: what has a ground of its own hides too, while it is drawn, and
      // so does a logo that staff chose: it can be a photo. v24326: half dark and
      // the colour of the airline as well: nobody reads a word under them)
      const art = module.type === 'logo' || module.type === 'flight-piece' && props.shows === 'logo';
      if (module.type !== 'box' && (behindNow(module, context) || (art ? plateOf(props) : takesSurface(module.type) && surfaceClass(module, seen)) || module.type === 'logo' && safePicture(props.src))) return isDrawn(module, context);
      // (a badge without its circle is a picture as large)
      if (module.type === 'sign') return (!!signDisc(module, context) || Schema.signShows(props) === 'emblem' && !!(signOfFlight(module, context).badge || {}).how) && !!signContent(module, context);
      if (module.type === 'box') return safeNumber(props.opacity, 5, 100, 100) === 100 && (!!behindNow(module, context) || !!brandBox(module, context) || !/^#[0-9a-f]{8}$/i.test(String(props.fill || '')) || !!runsInto(props) && runsInto(props).length < 9) && !safeNumber(props.skew, -45, 45, 0);
      return module.type === 'image' && !!props.src && props.fit === 'cover' && safeNumber(props.opacity, 5, 100, 100) === 100 || (module.type === 'city-photo' ? !!cityPhotoOf(props, context) : module.type === 'earth-map' && !!placeAt((context.airport || {}).iata)) && safeNumber(props.opacity, 5, 100, 100) === 100;
    };
    return shown.some(function (module, index) {
      const props = module.props || {};
      // (v24310: What to do now says all of them, in words)
      // (v24331: of one taken apart its words, or the word of the moment; where a
      // flight went is in what to do)
      if (module.type === 'flight-piece' && props.shows === 'todo') { if (!isGatePiece(props, context) || (todoNow(context) || {}).name !== name || ['', 'value', name === 'moved' ? 'under' : 'title'].indexOf(Schema.pieceOnly(props)) === -1) return false; }
      else if (module.type === 'flight-piece') { if (name === 'moved' || !Schema.saysFact(props) || props.shows !== 'status' || Schema.flightSide(context.family, props) !== 'departures' || !(pieceFact('status', 'departures', context) || {}).value) return false; }
      // (v24332: and the words that were a ready part of an older screen)
      else if (!tellsStatus(module, context) || word !== name) return false;
      if (module.type === 'text') { const under = underOf(module, seen, true); if (under.lost || under.ground && ckContrast(safeColor(props.color, '#ffffff').slice(0, 7), under.ground) < 2.5) return false; }
      if (module.type === 'flight-piece') {
        // (v24323: a Status that leaves the word to the place of the minutes says nothing)
        if (module.saidBeside && props.shows === 'status') return false;
        // (v24322: on a picture that is not dark nobody can say that it is read)
        // (v24323: nor on a Colour box in the colour of its letters)
        const under = underOf(module, seen), flat = under.ground ? '' : underOf(module, seen, true).ground;
        if (under.lost || flat && !readThere(module, flat, seen)) return false;
      }
      const at = box(module);
      return !shown.some(function (other, place) {
        if (other === module || !hides(other)) return false;
        const mine = Number(module.order) || 0, its = Number(other.order) || 0;
        if (its < mine || its === mine && place < index) return false;
        // (v24323: a fifth of it is enough to take the word away)
        const over = box(other), wide = Math.min(at.x + at.w, over.x + over.w) - Math.max(at.x, over.x), high = Math.min(at.y + at.h, over.y + over.h) - Math.max(at.y, over.y);
        return wide > 0 && high > 0 && wide * high >= 0.2 * at.w * at.h;
      });
    });
  }
  // words with the status of the flight in them, on an older screen (canvas.always):
  // on one made from empty the word is said by a Status, as before
  // (a ready Message that staff wrote says it only if they put it in)
  function tellsStatus(module, context) {
    const props = module.props || {}, ready = module.type === 'boarding-state', own = ready ? props.body : props.text;
    if (module.type === 'gate-flight' || ready && !own) return true;
    // (v24334: words that move past are gone half of the time)
    if (Schema.movesOf(module.type, props)) return false;
    if (!ready && (module.type !== 'text' || !(context.canvas && context.canvas.always === true))) return false;
    return /\{flight\.status\}/.test(String((own && typeof own === 'object' ? own[langOf(context)] : own) || ''));
  }
  // whether the word of the moment is read on a ground it knows nothing of, in
  // the colour it is drawn in
  function readThere(module, ground, context) {
    const inks = gateInks(module, context), tint = module.props.shows === 'todo' ? (todoNow(context) || {}).tint : (pieceFact('status', 'departures', context) || {}).tint;
    return ckContrast(tint ? inks.tint(tint) : inks.ink, ground) >= 2.5;
  }
  // what there is to say now, a moved flight first: { name, flight, city, gate }
  function alwaysSaid(documentModel, context) {
    if (!saysAlways(documentModel)) return [];
    context = Object.assign({}, context, { family: 'gids', airport: context.airport || documentModel.airport, canvas: documentModel.canvas, screenGround: context.screenGround || documentModel.canvas });
    const out = (Array.isArray(context.gateMoves) ? context.gateMoves : []).filter(function (move) { return move && move.flight && move.to; }).map(function (move) {
      return { name: 'moved', flight: String(move.flight), city: String(move.city || ''), gate: String(move.to) };
    });
    const row = flightOf(context, 'departures'), moment = row ? momentOfRow(row, context).name : '', parts = shownParts(effectiveModules(documentModel, context.scene).filter(function (part) { return part.enabled !== false; }), Object.assign({}, context, { canvas: documentModel.canvas }));
    // (with no flight at the gate, What to do now sends them on; the others
    // that moved are still said here)
    if (out.length && !row && partSays('moved', parts, context)) out.shift();
    if ((moment === 'final' || moment === 'cancelled') && !partSays(moment, parts, context)) {
      out.push({ name: moment, flight: row[0] && row[0] !== '—' ? String(row[0]) : '', city: (pieceFact('city', 'departures', context) || {}).value || '', gate: '' });
    }
    return out;
  }
  // several take turns, each for one round of the languages of the screen
  function alwaysNow(documentModel, context) {
    const said = alwaysSaid(documentModel, context);
    if (said.length < 2) return said[0] || null;
    const each = Math.max(8, (Number(documentModel.languages && documentModel.languages.rotationSeconds) || 12) * Math.max(1, (context.turns || languagesOf(documentModel, context.airport && context.airport.iata) || []).length));
    return said[turnAt(said.length, each, context)];
  }
  // ── THE EMERGENCY SCREEN (v24318) ───────────────────────────────────────
  // What every TV of an airport shows while its emergency screen is on and no
  // design of its own was picked for it: red, the words of the boards, the name
  // of the airport. Made here from the words on this page, so a TV draws it
  // with nothing more from the server. Nobody waits for a turn of the language:
  // two of them stand on it at once, the languages of the TV, and with more
  // than two the pair moves on. `tall`: for an upright TV.
  const EMERGENCY_ID = 'emergency-screen';
  function emergencyDocument(airport, codes, tall) {
    const created = Schema.newDocument({ airport: airport, family: 'fids', blank: true, name: EMERGENCY_ID });
    const said = (codes || []).filter(function (code) { return Schema.LANGUAGES.some(function (item) { return item.code === code; }); });
    const turns = said.length ? said : languagesOf(created, airport && airport.iata), two = turns.length > 1;
    // the words of a line in each language on screen: its own, or those of the
    // next one; a pair stays where it is. A small word stays with the one it
    // belongs to, so that no line ends on it (du personnel)
    const words = function (key, step) {
      const map = {};
      Schema.LANGUAGES.forEach(function (item) {
        const at = Math.max(0, turns.indexOf(item.code));
        map[item.code] = Strings.bs(key, turns.length > 2 ? turns[(at + step) % turns.length] : turns[step % turns.length]).replace(/(^|\s)(\S{1,3}) (?=\S{4})/g, '$1$2\u00a0');
      });
      return map;
    };
    const line = function (map, size, color, y, h) { return { type: 'text', props: { text: map, size: size, weight: 900, color: color, align: 'center' }, layout: { x: tall ? 5 : 11, y: y, w: tall ? 90 : 78, h: h } }; };
    const name = {};
    Schema.LANGUAGES.forEach(function (item) { name[item.code] = '{airport.name}'; });
    const small = tall ? 6 : 3.6, big = tall ? 10 : 6, pale = '#ffd7d8', white = '#ffffff';
    const lines = two
      ? [line(words('emergencyTitle', 0), small, pale, 7, 9), line(words('followStaff', 0), big, white, 17, 25), line(words('emergencyTitle', 1), small, pale, 47, 9), line(words('followStaff', 1), big, white, 57, 25)]
      : [line(words('emergencyTitle', 0), small * 1.3, pale, 14, 14), line(words('followStaff', 0), big * 1.2, white, 32, 38)];
    created.id = EMERGENCY_ID;
    created.languages = Object.assign({}, created.languages, { enabled: turns, rotationSeconds: 8 });
    created.canvas = Object.assign({}, created.canvas, tall ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 }, { background: '#7f1114' });
    created.modules = lines.concat([line(name, tall ? 4 : 2.4, pale, 87, 7)]).map(function (module, index) { return Schema.normalizeModule(Object.assign({ order: index }, module), created.family, index); });
    return created;
  }

  // what the band says now, for the page: it draws again when this changes
  function alwaysTurn(documentModel, context) {
    const now = alwaysNow(documentModel, context);
    return now ? [now.name, now.flight, now.city, now.gate].join('/') : '';
  }
  function alwaysHTML(documentModel, context) {
    const now = alwaysNow(documentModel, context);
    if (!now) return '';
    const shape = bandShape(documentModel.canvas), moved = now.name === 'moved';
    const word = TU(moved ? 'gateChange' : now.name === 'final' ? 'stFinalCall' : 'stCancelled', context);
    const who = '<span class="cm-always-flight" data-fit data-fit-floor="0.3">' + (now.flight ? '<bdi>' + escapeHTML(now.flight) + '</bdi>' : '') + (now.city ? '<bdi>' + escapeHTML(now.city) + '</bdi>' : '') + '</span>';
    return '<div class="cm-always is-' + now.name + (shape.tall ? ' is-tall' : '') + '" lang="' + langOf(context) + '" dir="' + (context.direction === 'rtl' ? 'rtl' : 'ltr') + '" style="height:' + shape.part.toFixed(2) + '%;font-family:' + escapeHTML(ckFont(context)) + '">' +
      '<b class="cm-always-word" data-fit data-fit-floor="0.3">' + escapeHTML(word) + '</b><div class="cm-always-more">' + who +
      (moved ? '<span class="cm-always-go" data-fit data-fit-floor="0.3">' + escapeHTML(TF('gateMovedProceed', context, { GATE: now.gate })) + '</span>' : '') + '</div></div>';
  }

  const OWN_PARTS = ['text', 'image', 'clock', 'box', 'flight-piece', 'logo', 'city-photo', 'sign'];
  const LISTS_AND_ADS = ['flight-table', 'claim-table', 'advertisement'];
  function canvasHTML(documentModel, context) {
    wearing(context);
    if (saysAlways(documentModel)) context = Object.assign({}, context, { byClock: true });
    const modules = Schema.readRound(effectiveModules(documentModel, context.scene), context.direction === 'rtl' ? 'rtl' : 'ltr', documentModel.family, bothWay(context)).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    let visible = modules.filter(function (module) { return module.enabled !== false; });
    let ground = '';
    if (documentModel.family === 'checkin') {
      context = checkinContext(visible, Object.assign({}, context, { ckLook: ckLookOf(documentModel.canvas) }), ckHiddenInUsual(documentModel, modules));
      visible = ckPlaces(modules, context);
      ground = ckGround(Object.assign({}, context, { canvas: documentModel.canvas }));
    }
    // a screen made from empty is in the letters of the boards (v24307: with
    // a list on it too, Schema.madeFromEmpty); beside the drawn parts of an
    // older design, words keep the letters of those
    else if (visible.length && (Schema.madeFromEmpty(documentModel) || visible.every(function (module) { return OWN_PARTS.indexOf(module.type) !== -1; }))) context = Object.assign({}, context, { ownOnly: true });
    if (documentModel.family === 'gids' && !context.editing) visible = stepsShare(visible, Object.assign({}, context, { canvas: documentModel.canvas }));
    visible = shownParts(visible, Object.assign({}, context, { canvas: documentModel.canvas }));
    // (pieceInk; v24308: with the photo of a city all over it, the screen is
    // that photo and no longer the colour under it)
    // (v24317: and the Earth all over it is the screen in the same way)
    const photo = visible.some(function (module) { return isWholePhoto(module) && !!cityPhotoOf(module.props || {}, context) || isWholeEarth(module) && !!placeAt((context.airport || {}).iata); });
    // v24310 - the colour of the airline of the flight, for the grounds that
    // follow it, and the shape of the picture, for the pieces that fill their box
    const airlineGround = airlineColour(context), canvas = canvasGround(documentModel.canvas, airlineGround);
    context = Object.assign({}, context, { airlineGround: airlineGround, airlineBright: airlineBright(context), screenGround: photo ? {} : canvas, photoGround: photo && visible.length > 1, screenParts: visible, screenShape: documentModel.canvas });
    // v24308: a gate change can stay for an hour, so what always shows covers
    // nothing: the parts of the screen stand closer together above it, each
    // with its share of the height that is left, and take their place again
    // when it goes
    // (v24323: not on the copy a part is measured on, studio-apart.js)
    const always = context.measuring ? '' : alwaysHTML(documentModel, context);
    if (always) context.roomShare = 1 - bandShape(documentModel.canvas).part / 100;
    const picked = context.editing && visible.find(function (module) { return module.id === context.selectedId; });
    let html = visible.map(function (module) { return moduleHTML(module, context); }).join('') + (picked ? frameHTML(picked, picked.type !== 'box' || picked.layout.h >= 1.5 && picked.layout.w >= 1.5 ? null : picked.layout.h <= picked.layout.w ? ['e', 'w'] : ['n', 's']) : '') + (context.editing ? marksHTML(visible, context.marks) : '');
    if (always) html = '<div class="cm-room" style="height:' + (100 - bandShape(documentModel.canvas).part).toFixed(2) + '%">' + html + '</div>';
    html = backdropHTML(canvas, context) + ground + html;
    if (!visible.length && context.editing) {
      html += '<div class="cm-blank"><b>An empty screen</b><span>Pick something under “Add” to put it here.</span></div>';
    }
    html += always;
    if (context.scene === 'emergency') html += emergencyOverlayHTML(context);
    return html;
  }

  // ── NOTHING CUT, NOTHING TINY (v24237) ──────────────────────────────────
  // Words break between them (css/studio-modules.css); what still does not
  // fit its box at the size the canvas gives it (a word longer than its
  // table column, a long name in a small module) is made smaller as one
  // piece, a step at a time, down to FIT_FLOOR of that size: never cut,
  // never an ellipsis, never split inside a word. Each [data-fit] element is
  // its own piece: a table cell, a module's whole content (its type is in em
  // of it), a line of words. The size it ends at is written in cqw of the
  // canvas, so the editor, which draws the same canvas smaller, gets the
  // same result, and a canvas that changes size keeps it. root is the
  // canvas (the player's frame, the editor's canvas, a thumbnail); the
  // player and the editor call this after every draw, and when the fonts
  // have come in. A page without layout (the tests' stand-in) does nothing.
  const FIT_FLOOR = 0.6;
  const FIT_STEP = 0.92;
  // Past its box: its scroll size, its words (a line pushed out at the
  // start side, which the scroll size does not count: a right-aligned title,
  // a centred panel), or its box past the box it sits in (a cell grown
  // taller than its row). Glyphs stand a little above and below their line
  // (a clock's digits on a line as tall as they are), so up and down the
  // words and a box that shows what passes it may be passed by a third of
  // the size. A box that hides what passes it is held to its lines: one
  // line past its foot is a line cut (a text block of two lines in a module
  // a little short for them lost the feet of its second line).
  function fitOverflows(el, size) {
    const slack = Math.max(1, size / 3);
    if (el.scrollWidth > el.clientWidth + 1) return true;
    const view = el.ownerDocument && el.ownerDocument.defaultView;
    const hides = !!(view && view.getComputedStyle(el).overflowY !== 'visible');
    if (el.scrollHeight > el.clientHeight + (hides ? 1 : slack)) return true;
    const a = el.getBoundingClientRect();
    const doc = el.ownerDocument;
    if (doc && typeof doc.createRange === 'function') {
      const range = doc.createRange();
      range.selectNodeContents(el);
      const words = range.getBoundingClientRect();
      if (words.width && (words.left < a.left - 1 || words.right > a.right + 1 || words.top < a.top - slack || words.bottom > a.bottom + slack)) return true;
    }
    const box = el.parentElement;
    if (!box) return false;
    const b = box.getBoundingClientRect();
    return a.width > b.width + 1 || a.height > b.height + 1;
  }
  function fitText(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return 0;
    const view = root.ownerDocument && root.ownerDocument.defaultView;
    const width = root.clientWidth;
    if (!view || typeof view.getComputedStyle !== 'function' || !width) return 0;
    // (the Earth is drawn in its places after every draw of a screen)
    if (view.StudioEarth) view.StudioEarth.fill(root);
    inkOnHead(root, view);
    // v24329 - a logo in the top bar takes its room when it comes: the name beside
    // it is fitted again then
    Array.prototype.forEach.call(root.querySelectorAll('.fx-brand-logo'), function (logo) {
      if (logo.complete !== false || logo.hasAttribute('data-waits') || typeof logo.addEventListener !== 'function') return;
      logo.setAttribute('data-waits', '');
      logo.addEventListener('load', function () { if (logo.isConnected) fitText(root); }, { once: true });
    });
    let shrunk = 0;
    const groups = {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-fit]'), function (el) {
      // from the size it was drawn at (its own style, if it has one)
      if (!el.hasAttribute('data-fit-from')) el.setAttribute('data-fit-from', el.style.fontSize || '');
      const from = el.getAttribute('data-fit-from');
      if (el.style.fontSize !== from) el.style.fontSize = from;
      let size = parseFloat(view.getComputedStyle(el).fontSize);
      if (!(size > 0)) return;
      // v24307 - a piece that is one big word goes down further before it is
      // cut (data-fit-floor), in as many steps as that takes
      // v24328 - and words of staff and a clock, whose letters can be of any
      // height: to one hundredth of the width of the screen, 19 px of a wide one
      const least = Number(el.getAttribute('data-fit-floor')) || (el.closest('.fx-text,.fx-clockblock,.ck-piece') ? Math.min(FIT_FLOOR, width / 100 / size) : FIT_FLOOR);
      const floor = size * least, steps = least < FIT_FLOOR ? Math.max(24, Math.ceil(Math.log(least) / Math.log(FIT_STEP))) : 12;
      // v24328 - and one that is as large as its place holds (data-fit-full) is
      // measured closer: half the way each time, never under one hundredth
      if (el.hasAttribute('data-fit-full')) {
        if (fitOverflows(el, size)) {
          // (data-fit-ems: its letters are so many times as large as it)
          const ems = Number(el.getAttribute('data-fit-ems')) || 1;
          let low = Math.min(size, width / 100 / ems), high = size;
          for (let turn = 0; turn < 11 && high - low > 0.25 / ems; turn += 1) {
            size = (low + high) / 2;
            el.style.fontSize = (size / width * 100).toFixed(4) + 'cqw';
            if (fitOverflows(el, size)) high = size; else low = size;
          }
          size = low;
          el.style.fontSize = (size / width * 100).toFixed(4) + 'cqw';
          shrunk += 1;
        }
      } else for (let step = 0; step < steps && size > floor && fitOverflows(el, size); step += 1) {
        size = Math.max(floor, size * FIT_STEP);
        el.style.fontSize = (size / width * 100).toFixed(4) + 'cqw';
        shrunk += 1;
      }
      const group = el.getAttribute('data-fit-group');
      if (group) (groups[group] = groups[group] || []).push({ el: el, size: size });
    });
    // a group (a column of a table, its heads) is one size: the smallest
    // any of it had to take
    Object.keys(groups).forEach(function (key) {
      const members = groups[key];
      const least = Math.min.apply(null, members.map(function (m) { return m.size; }));
      members.forEach(function (m) {
        if (m.size - least < 0.05) return;
        m.el.style.fontSize = (least / width * 100).toFixed(4) + 'cqw';
        shrunk += 1;
      });
    });
    return shrunk;
  }

  return {
    TRANSLATED_TITLES,
    runsInto: runsInto,
    statusText,
    displayTime,
    airlineFromFlight,
    escapeHTML,
    resolveTokens,
    WORD_PROPS,
    wordsFor,
    tokenReference,
    takesSurface,
    safePicture,
    adPictures,
    // the words of the boards in every language, for a part of staff's own
    wordsIn: function (key) { const out = {}; Schema.LANGUAGES.forEach(function (item) { const said = Strings ? Strings.bs(key, item.code) : ''; if (said) out[item.code] = said; }); return out; },
    inLanguage: ckIn,
    saysPageAlone,
    listNear,
    adPicturesNow,
    kitOf,
    airlineLogoOf,
    whiteFor,
    wordmarkOf,
    dayThere,
    turnOf,
    ownRow,
    rowSizes,
    rowPlace,
    rowHigh,
    momentOfRow,
    gateMoment,
    pieceFact,
    pieceLabelled,
    pieceInk,
    // the ink of a part on what staff put behind it, for the editor
    // (documentModel and its context: with what is under the part too, where that
    // is a colour or a picture of staff)
    inkBehind: function (module, wanted, documentModel, given) {
      if (!documentModel) return inkOf(module, {}, wanted);
      const context = Object.assign({}, given, { canvas: documentModel.canvas }), colour = airlineColour(context);
      const parts = shownParts(effectiveModules(documentModel, context.scene).sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).filter(function (part) { return part.enabled !== false; }), context);
      const its = Object.assign(context, { airlineGround: colour, airlineBright: airlineBright(context), screenGround: canvasGround(documentModel.canvas, colour), screenParts: parts }), part = parts.find(function (one) { return one.id === module.id; });
      return part && underOf(part, its).staff ? inkOf(part, its, wanted) : wanted;
    },
    airlineColour,
    COUNT_MOST,
    airportLogo,
    whiteLogo,
    cityPhotoOf,
    isWholePhoto,
    isWholeEarth,
    saysAlways,
    pageLeans,
    EMERGENCY_ID, emergencyDocument,
    alwaysSaid,
    alwaysTurn,
    bandShape,
    backdropHTML,
    moduleContent,
    moduleHTML,
    partsSince,
    effectiveModules,
    sceneRuleMatches,
    evaluateStateRules,
    counterRange,
    countersChosen,
    airportRecord,
    airportRecordAgain,
    airportLook,
    logoRows,
    languagesOf,
    checkinColours,
    // the typeface of a check-in screen, for the editor to wait for
    deskLetters: function (context) { return ckFont(Object.assign({}, context, { partFont: '', ckLook: ckLookOf(context.canvas) })); },
    checkinWordsRead,
    newYear: function (airport, nowMs) { return ckNewYear({ airport: airport, nowMs: nowMs }); },
    newYearTick,
    // what is copied from the boards, for the test that holds it equal to them
    checkinTables: Object.freeze({ colours: CK_COLOURS, gate: CK_GATE, plates: CK_PLATES, labels: CK_LABELS, flatBands: CK_FLAT_BANDS, looks: CK_LOOKS, cardOf: ckGate, lockups: CK_LOCKUPS, lightArt: CK_LIGHT_ART, letteringAlone: CK_LETTERING_ALONE, fonts: CK_FONTS, airportMarks: CK_AIRPORT_MARKS, states: CK_STATE, noChristmas: CK_NO_CHRISTMAS, noNewYear: CK_NO_NEW_YEAR, newYearAt: CK_NEW_YEAR_AT, snowOnly: CK_SNOW_ONLY, yearOnly: CK_YEAR_ONLY, newYearArt: CK_NEW_YEAR_ART, bands: CK_BANDS, left: ckLeft }),
    bothWay: bothWay,
    signInk: signInk,
    signDrawing: function (name) { return ownValue(SIGN_FILES, name) ? '/logos/icons/' + SIGN_FILES[name] + '.svg' : ''; },
    signDisc: signDisc,
    signOfFlight: signOfFlight,
    canvasHTML,
    wxIconName,
    fitText,
    FIT_FLOOR
  };
});
