(function (root, factory) {
  const schema = root && root.OrionStudioSchema || (typeof require === 'function' ? require('./studio-schema.js') : null);
  // The one store for passenger words (board-strings.js), loaded before this
  // file by the player and the Studio. docs/BOARD-LANGUAGES.md.
  const strings = root && root.BoardStrings || (typeof require === 'function' ? require('./board-strings.js') : null);
  // The page itself (window; globalThis under node): the tables of the
  // boards that js/shared-names.js puts on it are read off it as a row is
  // drawn (AIRLINES, below).
  const api = factory(schema, strings, root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioRender = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Schema, Strings, page) {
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
    return T(key, context).toLocaleUpperCase(Strings ? Strings.META[l].intl : 'en');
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

  function airlineArt(code) {
    if (!code || !page) return '';
    const tile = ownValue(page.FIDS_SHARED_TILE, code);
    if (typeof tile === 'string' && tile) return tile;
    const emblem = ownValue(page.FIDS_SHARED_EMBLEM, code);
    return typeof emblem === 'string' ? emblem : '';
  }

  // A carrier with no art leaves its square empty, and art that does not
  // load hides itself: the name beside it says whose flight it is.
  function airlineLogoHTML(code) {
    const art = airlineArt(code);
    if (!art) return '<span class="fx-logo"></span>';
    return '<span class="fx-logo"><img src="' + escapeHTML(art) + '" alt="" onerror="this.style.visibility=\'hidden\'"></span>';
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
      'flight.flight': departure[0],
      // v24238 — the airline's name as the boards print it (never its bare
      // code: blank when the boards have no name for it), and the gate: the
      // TV's own on a gate screen, else the next departure's. Two of the
      // retired Template Designer's placeholders, kept.
      'flight.airline': airlineFromFlight(departure[0]).name,
      'gate': context.gate || (departure[2] && departure[2] !== '—' ? departure[2] : ''),
      'flight.city': departure[1],
      'flight.gate': departure[2],
      'flight.time': displayTime(departure[3], context),
      'flight.status': statusText(departure[4], context),
      'arrival.flight': arrival[0],
      'arrival.city': arrival[1],
      'arrival.belt': arrival[2],
      'arrival.time': displayTime(arrival[3], context),
      'arrival.status': statusText(arrival[4], context),
      'weather.temp': weather.temperature != null ? weather.temperature + '°' + (weather.unit || 'C') : '—',
      'weather.condition': wxWord(weather, context) || '—'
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
  const SURFACED = ['flight-table', 'claim-table', 'gate-flight', 'text', 'clock'];
  function takesSurface(type) { return SURFACED.indexOf(type) !== -1; }
  function surfaceClass(module) {
    const surface = module.props && module.props.surface;
    if (surface === 'glass') return ' mod-surface-glass';
    if (surface === 'solid') return ' mod-surface-solid';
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
      ? resolveTokens(module.props.title, context)
      : escapeHTML(defaultTitle(context));
    const airportName = module.props.brandName
      ? resolveTokens(module.props.brandName, context)
      : escapeHTML(airportSaid(context));
    const brandLogo = context.brandLogo
      ? '<img class="fx-brand-logo" src="' + escapeHTML(context.brandLogo) + '" alt="">'
      : '<span class="fx-orbit"></span>';
    return '<div class="fx-header"><div class="fx-motif"><i></i><i></i><i></i><i></i><i></i></div>' +
      '<div class="fx-brand' + (module.props.panel === 'dark' ? ' is-dark' : '') + '">' + brandLogo + '<b data-fit>' + airportName + '</b></div>' +
      '<div class="fx-headright" data-fit><div class="fx-clock">' + escapeHTML(context.clock.time) + '</div>' +
      '<div class="fx-title">' + title + '<span class="fx-plane">✈</span></div>' +
      // the data badge (PREVIEW, READ-ONLY FLIGHTS) is the operator's, not a word for passengers
      '<div class="fx-headmeta">' + escapeHTML(context.clock.date) + (context.dataBadge ? '<span class="fx-databadge" data-operator> · ' + escapeHTML(context.dataBadge) + '</span>' : '') + ' · ' + escapeHTML(String(context.language).toUpperCase()) + '</div></div></div>';
  }

  const TABLE_COLUMNS = Object.freeze([
    // v24237 — the fixed columns in design pixels of the canvas (--dp,
    // css/studio-modules.css): the logo's 52, the airline's 170 (its name on
    // two lines where it needs them, Fluggesellschaft whole above the two);
    // the status the widest of the rest (EMBARQUEMENT whole at the row's size)
    { key: 'logo', track: 'calc(52 * var(--dp))', label: function () { return ''; } },
    { key: 'airline', track: 'calc(170 * var(--dp))', label: function (arrivals, context) { return T('colAirline', context); } },
    { key: 'destination', track: '1.8fr', label: function (arrivals, context) { return T(arrivals ? 'colFrom' : 'colTo', context); } },
    { key: 'flight', track: '1fr', label: function (arrivals, context) { return T('colFlight', context); } },
    { key: 'gate', track: '1.1fr', label: function (arrivals, context) { return T(arrivals ? 'colBelt' : 'gateWord', context); } },
    { key: 'time', track: '.9fr', label: function (arrivals, context) { return T('colTime', context); } },
    { key: 'status', track: '1.9fr', label: function (arrivals, context) { return T('colStatus', context); } }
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
      // a name with a hyphen in it is one word (Mont-Joli, never MONT- over
      // JOLI): it stands whole and is made smaller whole
      case 'destination': return '<span' + field + '>' + escapeHTML(String(row[1]).replace(/\s*\([A-Z]{3}\)$/, '')).replace(/\S*-\S*/g, function (word) { return '<span class="fx-whole">' + word + '</span>'; }) + '</span>';
      case 'flight': return '<span' + field + '>' + escapeHTML(row[0]) + '</span>';
      case 'gate': return '<span class="fx-gate"' + field + '>' + escapeHTML(row[2]) + '</span>';
      case 'time': return '<span' + field + '>' + escapeHTML(displayTime(row[3], context)) + '</span>';
      default: return '<span class="' + statusClass(row[4]) + '"' + field + '>' + escapeHTML(statusText(row[4], context)) + '</span>';
    }
  }

  function tableContent(module, context) {
    const direction = module.props.direction || (context.family === 'bids' || context.family === 'baggage' ? 'arrivals' : 'departures');
    const arrivals = direction === 'arrivals';
    const hidden = module.props.columns && typeof module.props.columns === 'object' ? module.props.columns : {};
    const columns = TABLE_COLUMNS.filter(function (column) { return hidden[column.key] !== false; });
    const grid = 'grid-template-columns:' + columns.map(function (column) { return column.track; }).join(' ') + ';';
    const perPage = Math.min(12, Math.max(3, Number(module.props.maxRows) || 5));
    let indexed = (context.rows && context.rows[direction] || []).map(function (row, index) { return { row: row, index: index }; });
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
    const pages = Math.max(1, Math.ceil(indexed.length / perPage));
    const page = turnAt(pages, tablePageSeconds(module.props), context);
    const source = indexed.slice(page * perPage, page * perPage + perPage);
    // the airline's head stands over its logo and its name (the logo's own
    // head is empty): Fluggesellschaft whole at the size of the others
    const heads = [];
    columns.forEach(function (column, index) {
      if (column.key === 'logo' && columns[index + 1] && columns[index + 1].key === 'airline') return;
      const span = column.key === 'airline' && index > 0 && columns[index - 1].key === 'logo' ? ' style="grid-column:span 2"' : '';
      heads.push('<span data-fit data-fit-group="' + escapeHTML(module.id + ':heads') + '"' + span + '>' + escapeHTML(column.label(arrivals, context)) + '</span>');
    });
    const header = '<div class="fx-cols" style="' + grid + '">' + heads.join('') + '</div>';
    let body = source.map(function (entry) {
      const row = entry.row;
      const editRef = context.editing ? ' data-flight-index="' + entry.index + '"' : '';
      return '<div class="fx-row' + rowSceneClass(context, row[4]) + '"' + editRef + ' style="' + grid + '">' +
        columns.map(function (column) { return tableCell(column.key, row, context, module.id); }).join('') + '</div>';
    }).join('');
    for (let filler = source.length; source.length && filler < perPage; filler += 1) body += '<div class="fx-row fx-row-blank"></div>';
    // no rows because the feed could not be read is said so, not "no flights"
    if (!source.length) body = '<div class="fx-empty" data-fit>' + escapeHTML(T(context.feedDown ? 'feedUnavailable' : 'noScheduled', context)) + '</div>';
    const pager = pages > 1 ? '<span class="fx-page">' + escapeHTML(TU('colPage', context)) + ' ' + (page + 1) + ' / ' + pages + '</span>' : '';
    const editPill = context.editing && context.selectedId === module.id
      ? '<button type="button" class="cm-edit-pill" data-edit-flights>✎ Edit flights</button>' : ''; // i18n-ok: operator
    return '<div class="fx-table' + surfaceClass(module) + '">' + header + body + pager + editPill + '</div>';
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
  function adPictureNow(props, context) {
    const pictures = adPictures(props);
    if (!pictures.length) return '';
    return pictures[turnAt(pictures.length, adSeconds(props), context)];
  }

  // Which of `count` pages or pictures is on screen, each `seconds` long, by
  // the clock of the context (one formula for the tables and the ads).
  function turnAt(count, seconds, context) {
    if (!(count > 1)) return 0;
    const nowMs = context && Number.isFinite(context.nowMs) ? context.nowMs : Date.now();
    return Math.floor(nowMs / 1000 / seconds) % count;
  }
  function tablePageSeconds(props) { return Math.min(60, Math.max(3, Number(props && props.pageSeconds) || 8)); }

  // v24238 — the page of a table or the picture of an ad on screen now, ''
  // for a module that does not turn: the player and the editor draw again
  // when this changes, not on every tick of their clock.
  function turnOf(module, context) {
    if (!module || module.enabled === false) return '';
    const props = module.props || {};
    if (module.type === 'advertisement') {
      const count = adPictures(props).length;
      return count > 1 ? String(turnAt(count, adSeconds(props), context)) : '';
    }
    if (module.type !== 'flight-table' && module.type !== 'claim-table') return '';
    const direction = props.direction || (context.family === 'bids' || context.family === 'baggage' ? 'arrivals' : 'departures');
    const perPage = Math.min(12, Math.max(3, Number(props.maxRows) || 5));
    const count = (context.rows && context.rows[direction] || []).length;
    return count > perPage ? String(turnAt(Math.ceil(count / perPage), tablePageSeconds(props), context)) : '';
  }

  function advertisementContent(module, context) {
    const picture = adPictureNow(module.props, context);
    if (picture) {
      // the picture fills the zone; words typed for it sit on it, in the
      // language on screen (no greeting over a picture nobody captioned)
      const words = (module.props.headline ? '<b>' + resolveTokens(module.props.headline, context) + '</b>' : '') +
        (module.props.body ? '<span>' + resolveTokens(module.props.body, context) + '</span>' : '');
      return '<div class="fx-image fx-ad-picture" style="position:relative">' +
        '<img src="' + escapeHTML(picture) + '" alt="" style="object-fit:cover">' +
        (words ? '<div class="mod-band" style="position:absolute;left:0;right:0;bottom:0;height:auto;padding:.7em 3%;border-radius:0;background:rgba(6,16,31,.84)">' + words + '</div>' : '') + '</div>';
    }
    // v23970 — an ad with no copy yet greets in the screen's language; the
    // English sample lines it carried showed on any screen left unedited.
    const headline = module.props.headline ? resolveTokens(module.props.headline, context) : escapeHTML(T('greetBoard', context));
    const body = module.props.body ? resolveTokens(module.props.body, context) : '';
    return '<div class="preview-ad mod-fill" data-fit><small class="ad-label">' + escapeHTML(TU('advertisement', context)) + '</small><b class="ad-head">' + headline + '</b><small class="ad-body">' + body + '</small></div>';
  }

  function weatherFooterContent(module, context) {
    const weather = context.weather || {};
    const temperature = weather.temperature != null ? weather.temperature + '°' + (weather.unit || 'C') : '—';
    const ticker = module.props.ticker ? resolveTokens(module.props.ticker, context)
      : escapeHTML(T('greetBoard', context)) + ' · ' + resolveTokens('{airport.name}', context);
    const chip = context.nextLanguage ? escapeHTML(context.nextLanguage) : escapeHTML(String(context.language || 'EN').toUpperCase());
    return '<div class="fx-footer"><span class="fx-temp">' + wxIconHTML(weather) + escapeHTML(temperature) + '<small>' + escapeHTML(wxWord(weather, context)) + '</small></span>' +
      '<span class="fx-ticker" data-fit>' + ticker + '</span>' +
      '<span class="fx-foot-right"><small>' + escapeHTML(context.editing ? (context.sceneLabel || '') : '') + '</small><span class="fx-chip">' + chip + '</span></span></div>';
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

  function gateFlightContent(module, context) {
    const departure = firstRow(context, 'departures');
    const gate = module.props.gate ? escapeHTML(module.props.gate) : escapeHTML(departure[2]);
    // v24237 — the status word takes the status colour, the gate line the
    // screen's white: a status colour belongs to a status word only
    return '<div class="preview-panel mod-fill mod-center gf-panel' + surfaceClass(module) + '" data-fit><small class="gf-status ' + statusClass(departure[4]) + '">' + escapeHTML(statusText(departure[4], context)) + '</small>' +
      '<h1 class="mod-huge">' + escapeHTML(departure[0]) + '</h1><h2 class="gf-dest">' + escapeHTML(departure[1]) + '</h2>' +
      '<p class="gf-gate">' + escapeHTML(T('gateWord', context)) + ' ' + gate + ' · ' + escapeHTML(displayTime(departure[3], context)) + '</p></div>';
  }

  function boardingStateContent(module, context) {
    const departure = firstRow(context, 'departures');
    const text = module.props.body
      ? resolveTokens(module.props.body, context)
      : escapeHTML(departure[0]) + ' · ' + escapeHTML(statusText(departure[4], context)) + ' · ' + escapeHTML(T('gateWord', context)) + ' ' + escapeHTML(departure[2]);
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
    const title = resolveTokens(module.props.title || T(fallbackTitle, context), context);
    const body = resolveTokens(module.props.body || TF(fallbackBody, context, { BELT: '{arrival.belt}' }), context);
    return '<div class="mod-band" data-fit><b>' + title + '</b><span>' + body + '</span></div>';
  }

  // ── CHECK-IN: ONLY WHAT IS KNOWN (v24277) ───────────────────────────────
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

  /** The rows of an airline. A typed name that no airline has filters nothing. */
  function rowsOfAirline(rows, airline) {
    if (!airline) return rows;
    if (airline.code) return rows.filter(function (row) { return airlineCode(row[0]) === airline.code; });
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
    '2L': '#CF0018', '3H': '#231F20 #231F20', '3U': '#D8000F', '4C': '#ED1650 #1B0088', '4N': '#F47B21 #0F2A55', '4T': '#222832 #1C2026',
    '5T': '#BA0C2F #BA0C2F', '8P': '#0C3473', '9K': '#1F4FA2 #1F4FA2', '9M': '#D42E12 #B52720', '9X': '#ED030F', A3: '#002677', AA: '#0078D2 #101820',
    AC: '#D82F2E #0A0A0A', AF: '#051039 #051039', AK: '#E32526', AM: '#0B2343 #0B2343', AN: '#313E64 #0C233F', AR: '#0078BE', AS: '#01426A #01426A',
    AT: '#C20831 #690A22', AV: '#D6001C #202020', AY: '#0C0243', AZ: '#0171CF', B6: '#003876 #003876', BA: '#2E5DA4 #075AAA', BI: '#645138 #412D12',
    BQ: '#E1241B #1B2A4A', CM: '#0032A0 #0032A0', CS: '#FF0000', CX: '#005D63', D7: '#E32526 #8D1414', DE: '#F08200', DI: '#EB0324',
    DL: '#003366 #003366', DM: '#520E77 #520E77', DY: '#EB0324', EI: '#006472', EK: '#D71921 #D71921', ET: '#5E8F4D', EW: '#B4175E', EY: '#C4921B',
    F8: '#7AFF94 #1C1C1C', F9: '#0F6744 #0E5FB0', FC: '#007DC8', FD: '#E32526 #8D1414', FI: '#001B71', FJ: '#473729', FR: '#073590',
    G6: '#001A2A #001A2A', HA: '#4B2D89 #4B286D', HF: '#027031 #027031', HO: '#7C0044', HV: '#05CE78', HX: '#DA2129', I2: '#D71920',
    IB: '#DC1C2E #D7192D', JD: '#EA4237', JL: '#CC0000', JQ: '#FF5115', JU: '#0C2752', JV: '#C8102E #910028', KE: '#051766', KG: '#004B85 #072F67',
    KL: '#00A1DE #003876', KP: '#6C321A #6C321A', LA: '#1B0088 #1B0088', LF: '#003082 #003082', LH: '#0A1D3D #05164D', LL: '#00B7C8', LO: '#252668',
    LX: '#E60005', LY: '#1B358F', MF: '#008CD5', MO: '#C8102E #10243F', MU: '#1B1D80', MX: '#001633', NH: '#0B318F', NZ: '#231F20',
    OB: '#1E6FD0 #0D2B60', OS: '#D81E05', OZ: '#D60815', PB: '#183677 #183677', PC: '#FDC33C', PD: '#254D87 #152C53', QF: '#DF0000',
    QK: '#D82F2E #0A0A0A', QN: '#62142E', QR: '#5C0931 #5C0931', QZ: '#E32526', RK: '#073590', RO: '#1E3A5F', RV: '#D82F2E #0A0A0A', SB: '#353E75',
    SK: '#000066', SN: '#E5002B', SP: '#3E57BE #183677', SQ: '#FCB130', TK: '#C8102E', TO: '#05CE78', TP: '#46A41A', TR: '#FFE900',
    TS: '#00B3F0 #0F4C81', U2: '#FF6600', UA: '#0033A0 #0033A0', UX: '#2D69E1', VJ: '#D91A21 #6F0000', VL: '#05164D #05164D', VS: '#DA0530',
    VY: '#FFCC00', W6: '#D3007F', WB: '#005DAF', WG: '#F7941D #0B1F3A', WL: '#0A2D79 #0A2D79', WN: '#304CB2 #304CB2', WR: '#00B2A9',
    WS: '#00B2A9 #003366', WT: '#E1241B #CD342B', XP: '#502E90', YN: '#272626 #272626', YP: '#1B75BC #1C3050'
  });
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
  // The fonts an airport may have (FIDS_APPROVED_FONT_STACKS); the board's own
  // is Bricolage Grotesque. The faces are css/font.css.
  const CK_FONTS = Object.freeze({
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
  // The countries with no winter snow in December (_fidsChristmasOn).
  const CK_NO_CHRISTMAS = 'AE BH KW OM QA SA DZ MA TN EG ET IL TR CN JP TH VN TW IR AF LY MV YE';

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
        Promise.resolve(page.fetch(CK_RECORDS + code, { cache: 'no-store' })).then(function (response) {
          if (response && response.ok) return response.json();
          if (response && response.status === 404) return {};
          throw new Error('no answer');
        }).then(function (record) {
          if (!record || typeof record !== 'object' || Array.isArray(record)) return;
          const was = JSON.stringify(kept.record || {});
          kept.record = record;
          if (JSON.stringify(record) !== was && typeof page.dispatchEvent === 'function' && typeof page.Event === 'function') page.dispatchEvent(new page.Event('resize'));
        }).catch(function () { kept.next = Date.now() + 60000; });
      } catch (error) { kept.next = Date.now() + 60000; }
    }
    return kept.record || {};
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
  function ckTyped(value, context) {
    return ckHalves(ckLangs(context).map(function (lang) {
      const own = ckIn(context, lang);
      const text = wordsFor(value, own);
      return { lang: lang, text: text, html: text ? resolveTokens(text, own) : '' };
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
  // What the parts of one screen are painted in: the airline's on a screen of
  // one airline (the gate sign), the airport's rows with none (the list).
  function ckPaint(context) {
    const airline = context.checkin ? context.checkin.airline : null;
    const iata = String(context.airport && context.airport.iata || '').toUpperCase();
    if (airline && (airline.name || airline.code)) {
      const own = ckCarrier(airline.mark || airline.code);
      const dark = own.dark || (ckLum(own.accent) < 120 ? own.accent : '#0A2E6B');
      const deep = ckDeep(dark);
      const black = ckLum(deep) < 14;
      return {
        accent: own.accent, ink: ckLum(own.accent) > 170 ? '#0F172A' : '#FFFFFF', dark: dark,
        // Moncton's band is its own cream, every other airport's the carrier at
        // 12% on white (fids-core.js _silkTint)
        bandTop: iata === 'YQM' ? '#F7F4EC' : ckMix('#FFFFFF', dark, 0.05), band: iata === 'YQM' ? '#F5F1E7' : ckMix('#FFFFFF', dark, 0.12),
        odd: black ? '#17181B' : ckMix(deep, '#000000', 0.12), even: black ? '#24262B' : ckMix(deep, '#FFFFFF', 0.09),
        card: black ? '#060606' : deep, cardEnd: black ? '#000000' : ckMix(deep, '#000000', 0.3),
        ground: black ? '#040404' : ckMix(deep, '#000000', 0.55), code: black ? '#C9CED6' : '#B8D3FF',
        label: black ? '#CFCBC2' : '#F4EEE2', labelEnd: black ? '#B6B1A7' : '#E7DECB', labelInk: black ? '#14171B' : dark
      };
    }
    const rows = airportRecord(iata).customColors || {};
    const odd = ckRgb(rows.rowOdd) && ckRgb(rows.rowEven) ? rows.rowOdd : '#0B0236';
    const even = ckRgb(rows.rowOdd) && ckRgb(rows.rowEven) ? rows.rowEven : '#00285C';
    const deep = ckDeep(even);
    return { accent: '#1D4C86', ink: '#FFFFFF', dark: '#071B3C', bandTop: '#FFFFFF', band: '#FFFFFF', odd: odd, even: even,
      card: deep, cardEnd: ckMix(deep, '#000000', 0.3), ground: ckMix(deep, '#000000', 0.6), code: '#B8D3FF', label: '#F4EEE2', labelEnd: '#E7DECB', labelInk: '#152C53' };
  }
  function ckFont(context) {
    const pick = airportRecord(context.airport && context.airport.iata).font;
    const stack = Object.prototype.hasOwnProperty.call(CK_FONTS, pick) ? CK_FONTS[pick] : CK_FONTS.bricolage;
    return Strings && Strings.withScripts ? Strings.withScripts(stack) : stack;
  }
  // what every part of the screen carries: its typeface and its paint
  function ckVars(context) {
    const p = ckPaint(context);
    return 'font-family:' + escapeHTML(ckFont(context)) + ';--ck-accent:' + p.accent + ';--ck-accent-ink:' + p.ink + ';--ck-dark:' + p.dark + ';--ck-band-top:' + p.bandTop + ';--ck-band:' + p.band +
      ';--ck-odd:' + p.odd + ';--ck-even:' + p.even + ';--ck-card:' + p.card + ';--ck-card-end:' + p.cardEnd + ';--ck-ground:' + p.ground + ';--ck-code:' + p.code + ';--ck-label:' + p.label + ';--ck-label-end:' + p.labelEnd + ';--ck-label-ink:' + p.labelInk + ';';
  }

  // The winter snow, 1 to 30 December at the airport, where Christmas Day is a
  // holiday (fids-core.js _fidsHolidayFor). An airport whose country is not
  // known has none, as on the boards.
  function ckSnow(context) {
    const airport = context.airport || {};
    const iata = String(airport.iata || '').toUpperCase();
    const country = String(airport.country || '').toUpperCase() || (/^Y[A-Z]{2}$/.test(iata) ? 'CA' : Strings && Strings.tempUnit && Strings.tempUnit('', airport.timezone) === 'F' ? 'US' : '');
    if (!/^[A-Z]{2}$/.test(country) || CK_NO_CHRISTMAS.split(' ').indexOf(country) !== -1) return false;
    try {
      const now = new Date(Number.isFinite(context.nowMs) ? context.nowMs : Date.now());
      const part = function (only) { return parseInt(Strings.date(now, langOf(context), only, airport.timezone || undefined), 10); };
      return part({ month: 'numeric' }) === 12 && part({ day: 'numeric' }) <= 30;
    } catch (error) { return false; }
  }

  // ── SIZES ───────────────────────────────────────────────────────────────
  // Everything is as large as its place allows, worked out before it is drawn
  // from how wide the words are in the boards' typefaces; fitText then holds
  // what is still too long, as everywhere.
  // how wide its letters run beside those of Bricolage Grotesque
  function ckFaceWidth(context) {
    const pick = String(airportRecord(context.airport && context.airport.iata).font || '');
    return pick.indexOf('ac-nord') === 0 ? 1.08 : pick.indexOf('cabinet') === 0 ? 1.05 : pick === 'bricolage-semicond' || pick === 'bricolage-cond' ? 0.87 : 1;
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
  // a part as a new design has it: its place, and what the editor asks in it
  function ckMade(type) { return Schema.MODULE_REGISTRY.checkin.find(function (item) { return item.type === type; }) || {}; }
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
  function ckPlaces(modules, context) {
    const shown = modules.filter(function (module) { return module.enabled !== false; });
    if (context.editing) return shown;
    const drawn = shown.filter(function (module) { return !ckEmpty(module); });
    const box = function (module) { const l = module.layout || {}; return { x: Number(l.x) || 0, y: Number(l.y) || 0, r: (Number(l.x) || 0) + (Number(l.w) || 0), b: (Number(l.y) || 0) + (Number(l.h) || 0) }; };
    const meet = function (a, b) { return a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.2 && b.y < a.b - 0.2; };
    const parts = modules.filter(function (module) { return CK_PARTS.indexOf(module.type) !== -1; });
    // a part staff deleted gives its place as one they hid does
    CK_PARTS.forEach(function (type) {
      const made = ckMade(type);
      if (made.layout && !parts.some(function (module) { return module.type === type; })) parts.push({ id: '', type: type, layout: made.layout });
    });
    const free = parts.filter(function (module) {
      return drawn.indexOf(module) === -1 && !drawn.some(function (other) { return meet(box(module), box(other)); });
    });
    if (!free.length) return drawn;
    // the rows of the column: parts beside each other are one row
    const rows = [];
    parts.filter(function (module) { return drawn.indexOf(module) !== -1 || free.indexOf(module) !== -1; })
      .sort(function (a, b) { return box(a).y - box(b).y; })
      .forEach(function (module) {
        const at = box(module);
        const last = rows[rows.length - 1];
        if (last && at.y < last.b - 0.2) { last.parts.push(module); last.b = Math.max(last.b, at.b); last.x = Math.min(last.x, at.x); last.r = Math.max(last.r, at.r); last.even = last.even && Math.abs(at.y - last.y) < 0.3 && Math.abs(at.b - last.b) < 0.3; }
        else rows.push({ y: at.y, b: at.b, x: at.x, r: at.r, parts: [module], even: true });
      });
    const others = drawn.filter(function (module) { return CK_PARTS.indexOf(module.type) === -1; });
    const placed = {};
    const open = rows.map(function (row) {
      const here = row.parts.filter(function (module) { return drawn.indexOf(module) !== -1; });
      // one of two beside each other: it takes the width of both
      if (here.length === 1 && row.parts.length > 1 && row.even) placed[here[0].id] = { x: row.x, w: row.r - row.x };
      return here;
    });
    const growers = [];
    open.forEach(function (here, index) { if (here.length === 1 && (here[0].type === 'flight-assignment' || here[0].type === 'counter-status')) growers.push(index); });
    const column = rows.length ? { x: Math.min.apply(null, rows.map(function (row) { return row.x; })), y: rows[0].y, r: Math.max.apply(null, rows.map(function (row) { return row.r; })), b: rows[rows.length - 1].b } : null;
    const clear = !!column && !others.some(function (module) { return meet(column, box(module)); });
    const wide = rows.every(function (row, index) { return !open[index].length || row.r - row.x >= 85; });
    if (growers.length && clear && wide && open.some(function (here) { return !here.length; })) {
      const gap = 2;
      const kept = rows.filter(function (row, index) { return open[index].length; });
      const room = rows[rows.length - 1].b - rows[0].y - gap * (kept.length - 1);
      const still = kept.reduce(function (sum, row) { return sum + (growers.some(function (index) { return rows[index] === row; }) ? 0 : row.b - row.y); }, 0);
      const grown = growers.reduce(function (sum, index) { return sum + rows[index].b - rows[index].y; }, 0);
      let y = rows[0].y;
      rows.forEach(function (row, index) {
        if (!open[index].length) return;
        const was = row.b - row.y;
        const h = growers.indexOf(index) === -1 ? was : was * (room - still) / grown;
        open[index].forEach(function (module) { placed[module.id] = Object.assign(placed[module.id] || {}, { y: y + (box(module).y - row.y) * h / was, h: (box(module).b - box(module).y) * h / was }); });
        y += h + gap;
      });
    }
    return drawn.map(function (module) { return placed[module.id] ? Object.assign({}, module, { layout: Object.assign({}, module.layout, placed[module.id]) }) : module; });
  }

  // What the parts of a check-in screen share: the airline picked on its
  // header, the counters under it, and the departures of that airline, which
  // are also the ones its {flight...} words tell of.
  function checkinContext(modules, context) {
    const brand = modules.find(function (module) { return module.type === 'airline-brand' && module.props && module.props.airline; });
    const desks = modules.find(function (module) { return module.type === 'counter-status'; });
    const airline = airlineOf(brand && brand.props.airline);
    const rows = context.rows || {};
    const departures = rows.departures || [];
    if (airline) airline.mark = ckMark(airline);
    return Object.assign({}, context, {
      languages: Array.isArray(context.languages) && context.languages.length ? context.languages : airportPair(context),
      checkin: { airline: airline, counters: desks && countersChosen(desks.props) ? counterRange(desks.props) : null, departures: departures },
      rows: Object.assign({}, rows, { departures: rowsOfAirline(departures, airline) })
    });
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
  function ckAirlineArt(airline) {
    const code = airline.mark || '';
    // the name in letters: on one line, or on two when it is long
    const ems = ckEms(airline.name);
    const name = '<b class="ck-name' + (ems * 5.4 > 42 ? ' is-long' : '') + '" style="font-size:' + (ems * 5.4 > 42 ? Math.max(2.4, Math.min(4.4, 68 / ems)) : 5.4).toFixed(2) + 'em">' + escapeHTML(airline.name) + '</b>';
    if (!code) return '<div class="ck-art no-art">' + name + '</div>';
    const img = function (cls, src) { return '<img class="' + cls + '" src="' + escapeHTML(src) + '" alt=""' + CK_NO_ART + '>'; };
    if (CK_LOCKUPS.split(' ').indexOf(code) !== -1) return '<div class="ck-art is-lockup">' + img('ck-letters', '/logos/airlines/star-lockups/' + code + '.svg') + name + '</div>';
    if (ownValue(CK_LIGHT_ART, code)) return '<div class="ck-art">' + img('ck-letters', CK_LIGHT_ART[code]) + name + '</div>';
    const word = page && ownValue(page.FIDS_SHARED_WORDMARK, code);
    const emblem = page && (ownValue(page.FIDS_SHARED_EMBLEM, code) || ownValue(page.FIDS_SHARED_TILE, code));
    const lettering = Array.isArray(word) && typeof word[0] === 'string' ? word[0] : '';
    const mark = typeof emblem === 'string' && emblem && !(lettering && CK_LETTERING_ALONE.split(' ').indexOf(code) !== -1) ? '<img class="ck-mark" src="' + escapeHTML(emblem) + '" alt="" onerror="this.style.display=\'none\'">' : '';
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

  function airlineBrandContent(module, context) {
    const props = module.props || {};
    const chosen = context.checkin && context.checkin.airline || airlineOf(props.airline);
    // a code the boards have no name for is never shown bare
    const airline = chosen && chosen.name ? chosen : null;
    if (airline && airline.mark === undefined) airline.mark = ckMark(airline);
    const box = ckBox(module, context, 100, 18);
    const tall = box.w / box.h < 4;
    const title = ckWord('checkinWord', context);
    const longest = ckLongest(title);
    const langs = ckLangs(context);
    const dates = ckHalves(langs.map(function (lang) {
      let date = ckDate(context, lang);
      date = date.charAt(0).toUpperCase() + date.slice(1);   // as on the boards: Dimanche 20 décembre
      return { lang: lang, text: date, html: escapeHTML(date) };
    }));
    const clock = escapeHTML(ckClock(context, ckLead(context)).replace(/\s+/g, '').toUpperCase());
    const range = context.checkin && context.checkin.counters;
    const typed = props.counters ? ckTyped(props.counters, context) : [];
    // upright, the signs of the counters stand right under it: only what staff
    // typed is said again
    const counters = typed.length ? typed : tall ? [] : range && range.to > range.from ? ckWord('countersRange', context, { RANGE: range.from + '–' + range.to }) : [];
    const snow = ckSnow(context);
    const flakes = snow ? '<i class="ck-flakes" aria-hidden="true"></i>' : '<i class="ck-gap" aria-hidden="true"></i>';
    const words = function (px) { return '<div class="ck-words" data-fit style="font-size:' + px.toFixed(2) + 'em">' + ckStack(title, 'ck-word') + '</div>'; };
    const side = function (px) { return '<div class="ck-words is-side" data-fit style="font-size:' + px.toFixed(2) + 'em">' + ckSide(title, 'ck-word') + '</div>'; };
    let date = '<span class="ck-date" data-fit>' + ckSide(dates) + '</span>';
    let desks = counters.length ? '<span class="ck-range" data-fit>' + ckSide(counters) + '</span>' : '';
    const open = function (kind, em, ends) { return '<div class="ck-head ' + kind + (tall ? ' is-tall' : '') + (snow ? ' has-snow' : '') + '" style="font-size:' + em.toFixed(4) + 'em;' + ckVars(Object.assign({}, context, { checkin: Object.assign({}, context.checkin, { airline: airline }) })) + (ends ? '--ck-s1:' + ends.toFixed(1) + '%;--ck-s2:' + (100 - ends).toFixed(1) + '%;' : '') + '">'; };
    if (airline) {
      // the gate sign at the size of this band: 1em is its 10 px
      const em = tall ? Math.min(box.w / 860, box.h / 240) : Math.min(box.h / 139, box.w / 10 / (80 + longest * 5 + 7));
      const room = tall ? box.h / em / 10 - 14.6 - (desks ? 3 : 0) : 0;
      const wide = box.w / em / 10 - 8;
      const one = Math.min(room * 0.6, wide / ckTogether(title)), two = Math.min(room / title.length * 0.84, wide / longest);
      const large = title.length > 1 ? 5 : Math.min(8, 40 / longest);
      const tab = tall ? (title.length === 1 || one >= two ? side(one) : words(two)) : words(large);
      if (desks && !tall) {
        // the counters and the date stand on one bar beside the tab, in one
        // size: the largest both have room for
        const letters = [dates, counters].reduce(function (sum, halves) { return sum + ckTogether(halves) + (halves.length - 1) * 0.38; }, 0);
        const bar = ' data-fit data-fit-group="' + escapeHTML(module.id + ':bar') + '" style="font-size:' + Math.min(1.95, (box.w / em / 10 - longest * large - 15.2) / letters).toFixed(3) + 'em"';
        date = '<span class="ck-date"' + bar + '>' + ckSide(dates) + '</span>';
        desks = '<span class="ck-range"' + bar + '>' + ckSide(counters) + '</span>';
      }
      return open('is-airline', em) + '<div class="ck-band">' + ckAirlineArt(airline) + flakes +
        '<div class="ck-now">' + ckAirportMark(context) + '<i class="ck-bar" aria-hidden="true"></i><b class="ck-clock" data-fit>' + clock + '</b></div>' + (snow ? '<i class="ck-ribbon" aria-hidden="true"></i>' : '') + '</div>' +
        '<div class="ck-datebar">' + (tall || !desks ? '<i class="ck-gap"></i>' : desks) + date + '</div><div class="ck-tab">' + tab + (tall ? desks : '') + '</div></div>';
    }
    // no airline: the band of the departures list, the airport in its middle
    const logo = airportRecord(context.airport && context.airport.iata).logo;
    const src = safePicture(context.brandLogo) || /^data:image\//.test(context.brandLogo || '') ? context.brandLogo : logo && safePicture(logo.url) ? logo.url : '';
    const iata = String(context.airport && context.airport.iata || '').toUpperCase();
    const centre = src || ownValue(CK_AIRPORT_MARKS, iata)
      ? ckAirportMark(Object.assign({}, context, { brandLogo: src }))
      : '<span class="ck-apmark is-name"><b>' + escapeHTML(ckShownCode(iata)) + '</b><small>' + escapeHTML(ckCity(iata) || airportSaid(context)) + '</small></span>';
    const em = tall ? Math.min(box.w / 760, box.h / 250) : box.h / 133;
    const wide = box.w / em / 10;
    // the words end where the solid colour of the band ends (its middle is
    // white behind the airport): 41 of 100 of its width at most
    const size = tall ? 0 : Math.min(title.length > 1 ? 5.4 : 7.4, (wide * 0.41 - 15.5) / longest);
    const ends = tall ? 0 : Math.max(30, Math.min(42, (15.5 + longest * size + 1.5) / wide * 100));
    const row = tall ? box.h / em / 10 - 14.5 - (desks ? 3 : 0) : 0;
    const one = Math.min(row * 0.6, (wide - 8) / ckTogether(title)), two = Math.min(row / title.length * 0.84, (wide - 8) / longest);
    return open('is-airport' + (desks && !tall ? ' has-desks' : ''), em, ends) + '<i class="ck-silk" aria-hidden="true"></i>' +
      (tall ? '' : '<div class="ck-title"><i class="ck-ico ck-ico-pass" aria-hidden="true"></i>' + words(size) + '</div>') + (snow ? '<i class="ck-flakes" aria-hidden="true"></i><i class="ck-flakes is-second" aria-hidden="true"></i>' : '') + centre +
      '<div class="ck-now"><b class="ck-clock" data-fit>' + clock + '</b><span class="ck-date" data-fit>' + (tall ? ckStack(dates) : ckSide(dates)) + '</span>' + (tall ? '' : desks) + '</div>' +
      (tall ? '<div class="ck-title">' + (title.length === 1 || one >= two ? side(one) : words(two)) + desks + '</div>' : '') + (snow ? '<i class="ck-ribbon" aria-hidden="true"></i>' : '') + '</div>';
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
    const word = page && ownValue(page.FIDS_SHARED_WORDMARK, code);
    const lettering = all && Array.isArray(word) ? word : null;
    return {
      code: code, art: airlineArt(code), lettering: lettering, name: all && !lettering ? airline.name : '',
      // beside the lettering of its airline a number has no code, as on the list
      number: all && (lettering || airline.name) ? number.slice(code.length) : number, whole: number,
      city: city, sub: sub && sub.toLowerCase() !== city.toLowerCase() ? sub : '', iata: iata ? ckShownCode(iata) : '',
      time: clock[1], half: (clock[2] || '').toUpperCase(), gate: row[2] && row[2] !== '—' ? String(row[2]) : '', status: status, state: ownValue(CK_STATE, row[4]) || '', raw: row[4]
    };
  }
  function ckTile(flight) {
    return '<span class="ck-tile">' + (flight.art ? '<img src="' + escapeHTML(flight.art) + '" alt="" onerror="this.style.visibility=\'hidden\'">' : '') + '</span>';
  }
  function ckWho(flight, group) {
    // the dark cut on the yellow and the orange row, the white one on the others
    const cut = flight.lettering && (flight.state === 'late' || flight.state === 'final' ? flight.lettering[0] : flight.lettering[1]);
    return ckTile(flight) + (cut ? '<span class="ck-lettering"><img src="' + escapeHTML(cut) + '" alt="' + escapeHTML(airlineFromFlight(flight.code).name) + '"></span>'
      : flight.name ? '<span class="ck-said" data-fit' + group('name') + '>' + escapeHTML(flight.name) + '</span>' : '') +
      '<span class="ck-number" data-field="flight" data-fit' + group('flight') + '>' + escapeHTML(flight.number) + '</span>';
  }
  function ckPlace(flight) {
    const place = '<span class="ck-city">' + escapeHTML(flight.city) + '</span>';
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
    const many = !airline || (!airline.code && !airline.mark);
    const group = function (key) { return ' data-fit-group="' + escapeHTML(module.id + ':' + key) + '"'; };
    if (list.length === 1 && box.h >= 240) return ckCards(ckFlight(list[0], context, false), module, context, box, open, group);

    const heads = { who: ckWord('colFlight', context), city: ckWord('destinationWord', context), time: ckWord('colTime', context), gate: ckWord('gateWord', context), status: ckWord('colStatus', context) };
    const HEAD = 30, HEADROW = 50, PAD = 24, GAP = 28;
    // The largest type at which the widest of the rows fits. In a narrow part
    // (an upright TV) a flight is two lines: what it is, when and where, then
    // the city and the status; three where a long city leaves the status no
    // room beside it.
    const plan = function (lines, count) {
      const two = lines > 1;
      const flights = list.slice(0, count).map(function (row) { return ckFlight(row, context, many); });
      const rowH = (box.h - HEADROW) / count;
      const widest = function (read) { return Math.max.apply(null, flights.map(read)); };
      const roomy = function (wide) { return wide * 1.03 + 4; };   // what a letter may be wider than its measure
      const head = function (key) { return ckTogether(heads[key]) * HEAD; };
      const small = function (px) { return Math.max(30, two ? px * 0.8 : Math.min(px * 0.8, rowH * 0.37)); };
      for (let px = Math.floor(Math.min(rowH * [0.54, 0.3, 0.235][lines - 1], 84)); px >= 30; px -= 1) {
        const name = widest(function (f) { return f.lettering ? 6.6 : f.name ? Math.min(9, ckEms(f.name)) : 0; });
        const who = px * (1.8 + (name ? name + 0.45 : 0) + widest(function (f) { return ckEms(f.number); }));
        const city = function (f) { return ckEms(f.city) * px + (f.sub ? (ckEms(f.sub) + 0.75) * Math.max(30, px * 0.8) : 0) + (f.iata ? (ckEms(f.iata) + 0.95) * px : 0); };
        const time = roomy(Math.max(head('time'), widest(function (f) { return ckEms(f.time) * px + (f.half ? (ckEms(f.half) + 0.16) * Math.max(30, px * 0.6) : 0); })));
        const gate = roomy(Math.max(head('gate'), widest(function (f) { return ckEms(f.gate || '—') * px; })));
        const said = function (f) { return two ? ckTogether(f.status) * small(px) : ckLongest(f.status) * (f.status.length > 1 ? small(px) : px * 0.92); };
        const status = roomy(Math.max(head('status'), widest(said)));
        const first = roomy(Math.max(who, head('who')));
        const total = PAD * 2 + (two ? Math.max(first + time + gate + GAP * 2, widest(function (f) { return lines > 2 ? roomy(Math.max(city(f), said(f))) : roomy(city(f)) + GAP * 1.4 + roomy(said(f)); }))
          : first + roomy(Math.max(widest(city), head('city'))) + time + gate + status + GAP * 4);
        if (total <= box.w || px === 30) return { lines: lines, two: two, count: count, px: px, rowH: rowH, small: small(px), first: first, time: time, gate: gate, status: status, flights: flights, fits: total <= box.w };
      }
      return null;
    };
    const slotsOf = function (room) { return Math.min(CHECKIN_FLIGHTS_MAX, list.length, Math.max(1, Math.floor((box.h - HEADROW + 1) / room))); };
    const ROOM = [88, 132, 156];   // how tall a flight is on one, two and three lines
    let best = null;
    for (let lines = 1; lines <= 3 && !(best && best.fits && best.px >= 36); lines += 1) {
      const next = plan(lines, slotsOf(ROOM[lines - 1]));
      if (next && (!best || (next.fits && (!best.fits || next.px > best.px)))) best = next;
    }
    // a few flights on a tall part: one line more where it makes them larger
    for (let lines = best ? best.lines + 1 : 4; lines <= 3 && best.fits && best.rowH >= ROOM[lines - 1]; lines += 1) {
      const next = plan(lines, best.count);
      if (next && next.fits && next.px >= best.px * 1.15) best = next;
    }
    if (!best) best = { lines: 1, two: false, count: 1, px: 30, rowH: box.h - HEADROW, small: 30, first: 220, time: 150, gate: 120, status: 200, flights: [ckFlight(list[0], context, many)] };
    const px = function (n) { return 'calc(' + n.toFixed(1) + ' * var(--dp))'; };
    const tracks = (best.two ? ['minmax(0,1fr)', px(best.time), px(best.gate)] : [px(best.first), 'minmax(0,1fr)', px(best.time), px(best.gate), px(best.status)]).join(' ');
    const headHTML = function (key, end) { return '<span class="ck-h' + (end ? ' ck-h-end' : '') + '" data-fit' + group('heads') + '>' + ckSide(heads[key]) + '</span>'; };
    const rows = best.flights.map(function (flight, index) {
      const who = '<span class="ck-who">' + ckWho(flight, group) + '</span>';
      const city = '<span class="ck-to" data-field="city" data-fit' + group('city') + '>' + ckPlace(flight) + '</span>';
      const when = '<span class="ck-time" data-field="time" data-fit' + group('time') + '>' + ckClockTime(flight) + '</span>' +
        '<span class="ck-gate' + (flight.gate ? '' : ' is-none') + '" data-field="gate" data-fit' + group('gate') + '>' + escapeHTML(flight.gate || '—') + '</span>';
      const status = '<span class="ck-status' + (flight.status.length > 1 ? ' is-pair' : '') + '" data-field="status" data-fit' + group('status') + '>' + (best.two ? ckSide(flight.status) : ckStack(flight.status)) + '</span>';
      return '<div class="ck-row' + (flight.state ? ' is-' + flight.state : '') + (index % 2 ? ' is-even' : '') + rowSceneClass(context, flight.raw) + '">' +
        (best.two ? '<div class="ck-line-one">' + who + when + '</div><div class="ck-line-two">' + city + (best.lines > 2 ? '</div><div class="ck-line-two">' : '') + status + '</div>' : who + city + when + status) + '</div>';
    }).join('');
    return open((best.two ? ' is-two' : '') + (many ? ' is-all' : ''), '--ck-px:' + best.px + ';--ck-small:' + best.small.toFixed(1) + ';--ck-tracks:' + tracks + ';--ck-lines:' + (best.lines > 2 ? Math.max(best.px * 0.16, best.rowH * 0.05) : Math.max(best.px * 0.3, best.rowH * 0.1)).toFixed(1) + ';') +
      '<div class="ck-cols">' + headHTML('who') + (best.two ? '' : headHTML('city')) + headHTML('time') + headHTML('gate', best.two) + (best.two ? '' : headHTML('status', true)) + '</div>' + rows + '</div>';
  }

  // One flight: the cards of the gate sign, each with its label on a tab.
  function ckCards(flight, module, context, box, open, group) {
    const narrow = box.w < 1300;
    const lines = narrow ? 3 : 2;
    const GAP = 14;
    const rowH = (box.h - GAP * (lines - 1)) / lines;
    const tab = Math.min(52, Math.max(42, rowH * 0.25));
    const orb = Math.min(rowH * 0.5, narrow ? 100 : 112);
    const cell = function (key, label, spans, icon, value, ems, cls, max) {
      const width = (box.w - GAP * (12 - 1)) / 12 * spans + GAP * (spans - 1) - orb - 62;
      const size = Math.min((rowH - tab) * (max || 0.78), width / Math.max(0.6, ems));
      return '<div class="ck-card ck-card-' + key + '" style="grid-column:span ' + spans + '"><span class="ck-orb' + (icon.cls || '') + '">' + icon.html + '</span><span class="ck-label" data-fit' + group('labels') + '>' + ckSide(label) + '</span>' +
        '<span class="ck-value' + (cls || '') + '" data-field="' + key + '" data-fit style="font-size:' + ckEm(size) + '">' + value + '</span></div>';
    };
    const ico = function (name) { return { html: '<i class="ck-ico ck-ico-' + name + '"></i>' }; };
    const good = statusClass(flight.raw);
    const tone = good === 'status-bad' ? ' is-bad' : flight.state === 'late' || flight.state === 'final' || flight.state === 'shut' ? ' is-warn' : good === 'status-plain' ? '' : ' is-good';
    const number = cell('flight', ckWord('colFlight', context), narrow ? 7 : 4, flight.art ? { cls: ' is-tile', html: '<img src="' + escapeHTML(flight.art) + '" alt="" onerror="this.style.visibility=\'hidden\'">' } : ico('away'), '<bdi dir="ltr">' + escapeHTML(flight.whole) + '</bdi>', ckEms(flight.whole));
    const to = cell('city', ckWord('destinationWord', context), narrow ? 12 : 8, flight.iata ? { html: '<b>' + escapeHTML(flight.iata) + '</b>' } : ico('ring'), ckPlace(Object.assign({}, flight, { iata: '' })), ckEms(flight.city) + (flight.sub ? (ckEms(flight.sub) + 0.8) * 0.6 : 0));
    const time = cell('time', ckWord('appDepTime', context), narrow ? 7 : 4, ico('away'), '<bdi dir="ltr">' + escapeHTML(flight.time + flight.half.toLowerCase()) + '</bdi>', ckEms(flight.time + flight.half.toLowerCase()));   // 1:45pm, as on the gate sign
    const gate = cell('gate', ckWord('gateWord', context), narrow ? 5 : 3, ico('pass'), escapeHTML(flight.gate || '—'), ckEms(flight.gate || '—'), flight.gate ? '' : ' is-none');
    const status = cell('status', ckWord('colStatus', context), 5, ico('bell'), ckStack(flight.status), ckLongest(flight.status), tone + (flight.status.length > 1 ? ' is-pair' : ''), flight.status.length > 1 ? 0.42 : 0.7);
    return open(' is-cards', '--ck-tab:' + tab.toFixed(1) + ';--ck-orb:' + orb.toFixed(1) + ';--ck-lines:' + lines + ';') + (narrow ? number + gate + to + time + status : number + to + time + gate + status) + '</div>';
  }

  // ── THE COUNTERS ────────────────────────────────────────────────────────
  // Each counter is a sign: its number first, then Open or Closed. An open one
  // is a raised card with a lit plate under it and a tick; a closed one is an
  // empty outline, its number struck through, with a bar: told apart by the
  // words and the shape, not by the colour alone. They stand in as many lines
  // as makes the numbers largest with the words still read from far.
  // what the Studio asks where a part has nothing yet (studio-schema.js)
  function ckAsked(module) { return ckMade(module.type).ask || ''; }
  function counterStatusContent(module, context) {
    const props = module.props || {};
    if (!countersChosen(props)) {
      // the place of the strip, asked for in the Studio only
      return context.editing ? '<div class="ck-ask" data-operator>' + escapeHTML(ckAsked(module)) + '</div>' : '';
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
  function ckLine(halves, module, context, example) {
    const box = ckBox(module, context, 96, 8);
    const side = Math.min(box.h * 0.5, 62, (box.w - 90) / Math.max(1, ckTogether(halves)));
    const stack = Math.min(box.h * 0.36, 62, (box.w - 90) / Math.max(1, ckLongest(halves)));
    return '<div class="ck-line' + (example ? ' ck-example' : '') + '" data-fit style="' + ckVars(context) + 'font-size:' + ckEm(Math.max(side, stack)) + '"><span>' + (halves.length < 2 || side >= stack ? ckSide(halves) : ckStack(halves)) + '</span></div>';
  }
  function queueGuidanceContent(module, context) {
    const words = module.props && module.props.body ? ckTyped(module.props.body, context) : [];
    if (words.length) return ckLine(words, module, context);
    return context.editing ? ckLine(ckWord('queueSample', context, { N: '…' }).slice(0, 1), module, context, true) : '';
  }

  // A line for the passengers. With nothing typed it greets: when check-in
  // opens is the rule of each airline, so staff type it.
  function passengerMessageContent(module, context) {
    const props = module.props || {};
    const title = props.title ? ckTyped(props.title, context) : [];
    const body = props.body ? ckTyped(props.body, context) : [];
    const lines = title.length ? title : body.length ? [] : ckWord('greetBoard', context);
    const halves = lines.length && body.length
      ? lines.map(function (half) { const more = body.find(function (other) { return other.lang === half.lang; }); return more ? { lang: half.lang, text: half.text + ' · ' + more.text, html: half.html + ' · ' + more.html } : half; })
      : lines.length ? lines : body;
    return ckLine(halves, module, context);
  }

  function rampMilestonesContent(module, context) {
    const arrival = firstRow(context, 'arrivals');
    return '<div class="preview-panel mod-fill mod-pad ops-panel" data-fit><h3>Ramp milestones</h3>' +
      '<p class="status-good">● Aircraft on blocks · 21:08</p><p class="status-good">● First bag scanned · 21:15</p>' +
      '<p style="color:var(--blue)">● 50% bags delivered · In progress</p><p>● Last bag · Target 21:39</p>' +
      '<small style="color:var(--muted)">' + escapeHTML(arrival[0]) + ' · ' + escapeHTML(arrival[1]) + '</small></div>';
  }

  function transferBagsContent() {
    return '<div class="preview-panel mod-fill mod-pad ops-panel" data-fit><small>TRANSFERS</small><h2>12 bags</h2><p class="status-warn">4 priority</p></div>';
  }

  function beltHealthContent() {
    return '<div class="preview-panel mod-fill mod-pad ops-panel" data-fit><small>BELT HEALTH</small><h2 class="status-good">Online</h2><p>BHS · BSM · PLC</p></div>';
  }

  function passengerPreviewContent(module, context) {
    const arrival = firstRow(context, 'arrivals');
    return '<div class="preview-panel mod-fill mod-pad ops-panel" data-fit><small>PASSENGER DISPLAY</small><h3>' + escapeHTML(arrival[0]) + ' · ' + escapeHTML(arrival[1]) + '</h3>' +
      '<div class="mod-belt"><small>CAROUSEL</small><div>' + escapeHTML(arrival[2]) + '</div></div><p class="status-good">Bags arriving now</p></div>';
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

  function textBlockContent(module, context) {
    const props = module.props;
    // v24237 — never under 1cqw (19 px on a 1920 TV): 0.6, the smallest the
    // editor offered, was 11 px on the wall
    const style = 'font-size:' + safeNumber(props.size, 1, 12, 2) + 'cqw;' +
      'font-weight:' + safeNumber(props.weight, 300, 900, 700) + ';' +
      'color:' + safeColor(props.color, '#ffffff') + ';' +
      'justify-content:' + (props.align === 'center' ? 'center' : props.align === 'right' ? 'flex-end' : 'flex-start') + ';' +
      'text-align:' + (props.align === 'center' ? 'center' : props.align === 'right' ? 'right' : 'left') + ';' +
      (props.uppercase === false ? '' : 'text-transform:uppercase;letter-spacing:.04em;');
    // the placeholder is for the editor only; a published screen shows nothing
    // the editor's hint for an empty block, never on a passenger screen — i18n-ok: operator
    const text = props.text || (context.editing ? 'Text block — edit me' : '');
    return '<div class="fx-text" data-fit style="' + style + '">' + resolveTokens(text, context) + '</div>';
  }

  function boxBlockContent(module) {
    const props = module.props;
    const style = 'background:' + safeColor(props.fill, '#f9c20b') + ';' +
      'opacity:' + (safeNumber(props.opacity, 5, 100, 100) / 100) + ';' +
      'border-radius:' + safeNumber(props.radius, 0, 20, 0) + 'cqw;' +
      (safeNumber(props.skew, -45, 45, 0) !== 0 ? 'transform:skewX(' + safeNumber(props.skew, -45, 45, 0) + 'deg);' : '');
    return '<div class="fx-boxfill" style="' + style + '"></div>';
  }

  function imageBlockContent(module, context) {
    const props = module.props;
    // the hint is the editor's; a screen shows nothing where no picture is
    if (!props.src) return context && context.editing ? '<div class="mod-placeholder">Image — choose from the asset library</div>' : '';
    const fit = props.fit === 'cover' ? 'cover' : 'contain';
    // v24238 — corner radius and opacity, as the box block has (the retired
    // Template Designer's picture had both)
    const radius = safeNumber(props.radius, 0, 20, 0);
    const opacity = safeNumber(props.opacity, 5, 100, 100);
    return '<div class="fx-image" style="background:' + safeColor(props.bg, '#00000000').replace('#00000000', 'transparent') +
      (radius ? ';border-radius:' + radius + 'cqw' : '') + (opacity < 100 ? ';opacity:' + (opacity / 100) : '') + '">' +
      '<img src="' + escapeHTML(props.src) + '" alt="" style="object-fit:' + fit + '"></div>';
  }

  function clockBlockContent(module, context) {
    const props = module.props;
    const size = safeNumber(props.size, 1, 12, 3.2);
    const date = props.showDate === false ? '' : '<small>' + escapeHTML(context.clock.date) + '</small>';
    // v24238 — a 24-hour clock on any language when staff choose it (the
    // retired Template Designer's 12/24 choice); otherwise the language on
    // screen decides, as on the boards (5:35pm in English, 17:35 in the rest)
    const time = props.clock24 === true && context.clock.time24 ? context.clock.time24 : context.clock.time;
    return '<div class="fx-clockblock" style="color:' + safeColor(props.color, '#ffffff') + '"><b data-fit style="font-size:' + size + 'cqw">' + escapeHTML(time) + '</b>' + date + '</div>';
  }

  // ── WORDS STAFF TYPE (v24237) ───────────────────────────────────────────
  // A word a passenger reads that staff typed (a headline, a message, a
  // text block) is a map of the board languages, { en, fr, ... }, and the
  // canvas shows the one for the language on screen. A plain string, from a
  // design made before, is in one language only: the editor shows it, a TV
  // (context.strictWords) never does, so no line reaches a passenger in one
  // language while the rest of the screen reads in another. The Studio and
  // the server ask for all nine before a design goes on a TV.
  const WORD_PROPS = Object.freeze({
    text: ['text'],
    advertisement: ['headline', 'body'],
    'airport-header': ['title', 'brandName'],
    weather: ['ticker'],
    'boarding-state': ['body'],
    'queue-guidance': ['body'],
    'oversize-message': ['title', 'body'],
    'passenger-message': ['title', 'body'],
    'airline-brand': ['counters']
  });

  function wordsFor(value, context) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const lang = langOf(context);
      if (typeof value[lang] === 'string' && value[lang]) return value[lang];
      if (context && context.strictWords) return '';
      // the editor, a language not filled in yet: the first there is
      const first = Object.keys(value).find(function (key) { return typeof value[key] === 'string' && value[key]; });
      return first ? value[first] : '';
    }
    if (typeof value === 'string') return context && context.strictWords ? '' : value;
    return '';
  }

  function withWords(module, context) {
    const keys = WORD_PROPS[module.type];
    const props = module.props || {};
    if (!keys || !keys.some(function (key) { return props[key] !== undefined; })) return module;
    const shown = Object.assign({}, props);
    keys.forEach(function (key) { if (props[key] !== undefined) shown[key] = wordsFor(props[key], context); });
    return Object.assign({}, module, { props: shown });
  }

  function moduleContent(module, context) {
    const given = module;
    module = withWords(module, context || {});
    switch (module.type) {
      case 'text': return textBlockContent(module, context);
      case 'box': return boxBlockContent(module);
      case 'image': return imageBlockContent(module, context);
      case 'clock': return clockBlockContent(module, context);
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
      case 'flight-assignment': return flightAssignmentContent(given, context);
      case 'counter-status': return counterStatusContent(given, context);
      case 'queue-guidance': return queueGuidanceContent(given, context);
      case 'ramp-milestones': return rampMilestonesContent(module, context);
      case 'transfer-bags': return transferBagsContent();
      case 'belt-health': return beltHealthContent();
      case 'passenger-preview': return passengerPreviewContent(module, context);
      default: return '<div class="mod-placeholder">' + escapeHTML(module.type) + '</div>';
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
      default: return false;
    }
  }

  function evaluateStateRules(documentModel, context) {
    const matches = (documentModel.scenes || []).filter(function (scene) {
      return scene.id !== 'default' && sceneRuleMatches(scene.rule, context);
    });
    if (!matches.length) return 'default';
    matches.sort(function (a, b) { return (b.priority || 0) - (a.priority || 0); });
    return matches[0].id;
  }

  function handlesHTML() {
    return ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(function (direction) {
      return '<i class="cm-handle cm-' + direction + '" data-handle="' + direction + '"></i>';
    }).join('');
  }

  function placeOf(module) {
    const layout = module.layout || { x: 30, y: 30, w: 40, h: 30 };
    return 'left:' + layout.x + '%;top:' + layout.y + '%;width:' + layout.w + '%;height:' + layout.h + '%;';
  }

  function moduleHTML(module, context) {
    const selected = context.editing && context.selectedId === module.id;
    const entrance = entranceOf(module, context);
    const style = placeOf(module) + 'z-index:' + (10 + (module.order || 0)) + ';' + entrance.style;
    const ground = module.type === 'text' || module.type === 'clock' ? surfaceClass(module) : '';
    return '<div class="canvas-module' + (selected ? ' is-selected' : '') + ground + entrance.name + '" data-module-id="' + escapeHTML(module.id) + '" data-module-type="' + escapeHTML(module.type) + '" style="' + style + '">' +
      moduleContent(module, context) + '</div>';
  }

  // v24277 — THE FRAME OF WHAT IS PICKED: its line and its handles, above the
  // whole picture. What is picked stays where it is, in front of or behind
  // the others: it was drawn over everything while picked, so "Put behind"
  // showed nothing, and a big part hid the words that stand on it. The line
  // moves it too, for a part that is under another one.
  function frameHTML(module) {
    return '<div class="cm-frame" data-frame="' + escapeHTML(module.id) + '" style="' + placeOf(module) + '">' +
      ['n', 'e', 's', 'w'].map(function (side) { return '<i class="cm-edge cm-edge-' + side + '"></i>'; }).join('') + handlesHTML() + '</div>';
  }

  // v24277 — HOW A PART COMES ON (the Motion tab): it fades in or slides up
  // when the screen starts, and when a state switches it on. The page keeps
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
  function backdropHTML(canvas) {
    const source = canvas && typeof canvas === 'object' ? canvas : {};
    const colour = /^#[0-9a-fA-F]{3,8}$/.test(String(source.background || '')) ? source.background : '';
    const picture = safePicture(source.backgroundImage) ? source.backgroundImage : '';
    if (!colour && !picture) return '';
    const fit = Object.prototype.hasOwnProperty.call(BACKDROP_FITS, source.backgroundFit) ? source.backgroundFit : 'cover';
    return '<div class="cm-backdrop" aria-hidden="true" style="position:absolute;inset:0;z-index:0;pointer-events:none;' +
      (colour ? 'background-color:' + colour + ';' : '') +
      (picture ? 'background-image:url(&quot;' + escapeHTML(picture) + '&quot;);background-position:center;' + BACKDROP_FITS[fit] + ';' : '') + '"></div>';
  }

  function canvasHTML(documentModel, context) {
    const modules = effectiveModules(documentModel, context.scene).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    let visible = modules.filter(function (module) { return module.enabled !== false; });
    let ground = '';
    if (documentModel.family === 'checkin') {
      context = checkinContext(visible, context);
      visible = ckPlaces(modules, context);
      ground = ckGround(Object.assign({}, context, { canvas: documentModel.canvas }));
    }
    const picked = context.editing && visible.find(function (module) { return module.id === context.selectedId; });
    let html = backdropHTML(documentModel.canvas) + ground + visible.map(function (module) { return moduleHTML(module, context); }).join('') + (picked ? frameHTML(picked) : '');
    if (!visible.length && context.editing) {
      html += '<div class="cm-blank"><b>Blank display</b><span>Add modules and building blocks from the Build pane, or press ＋.</span></div>';
    }
    if (context.showGrid) html += '<div class="cm-grid"></div>';
    if (context.showSafe) html += '<div class="cm-safe"></div>';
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
    let shrunk = 0;
    const groups = {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-fit]'), function (el) {
      // from the size it was drawn at (its own style, if it has one)
      if (!el.hasAttribute('data-fit-from')) el.setAttribute('data-fit-from', el.style.fontSize || '');
      const from = el.getAttribute('data-fit-from');
      if (el.style.fontSize !== from) el.style.fontSize = from;
      let size = parseFloat(view.getComputedStyle(el).fontSize);
      if (!(size > 0)) return;
      const floor = size * FIT_FLOOR;
      for (let step = 0; step < 12 && size > floor && fitOverflows(el, size); step += 1) {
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
    turnOf,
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
    // what is copied from the boards, for the test that holds it equal to them
    checkinTables: Object.freeze({ colours: CK_COLOURS, lockups: CK_LOCKUPS, lightArt: CK_LIGHT_ART, letteringAlone: CK_LETTERING_ALONE, fonts: CK_FONTS, airportMarks: CK_AIRPORT_MARKS, states: CK_STATE, noChristmas: CK_NO_CHRISTMAS }),
    canvasHTML,
    wxIconName,
    fitText,
    FIT_FLOOR
  };
});
