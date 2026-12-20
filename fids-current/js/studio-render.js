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
    const key = 'apHdr' + context.airport.iata;
    const name = context.airport.name || '';
    const known = name && Strings ? Strings.entry(key) : null;
    if (known && known.en === name) return T(key, context);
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
  const CHECKIN_FLIGHTS_MAX = 4;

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

  // What the parts of a check-in screen share: the airline picked on its
  // header, the counters under it, and the departures of that airline, which
  // are also the ones its {flight...} words tell of.
  function checkinContext(modules, context) {
    const brand = modules.find(function (module) { return module.type === 'airline-brand' && module.props && module.props.airline; });
    const desks = modules.find(function (module) { return module.type === 'counter-status'; });
    const airline = airlineOf(brand && brand.props.airline);
    const rows = context.rows || {};
    const departures = rows.departures || [];
    return Object.assign({}, context, {
      checkin: { airline: airline, counters: desks ? counterRange(desks.props || {}) : null, departures: departures },
      rows: Object.assign({}, rows, { departures: rowsOfAirline(departures, airline) })
    });
  }

  function airlineBrandContent(module, context) {
    const airline = airlineOf(module.props.airline);
    const airport = airportSaid(context);
    // a code the boards have no name for is never shown bare
    const name = airline ? airline.name : '';
    const art = name ? airlineArt(airline.code) : '';
    const range = context.checkin && context.checkin.counters;
    const counters = module.props.counters ? resolveTokens(module.props.counters, context)
      : range && range.to > range.from ? escapeHTML(TF('countersRange', context, { RANGE: range.from + '–' + range.to })) : '';
    return '<div class="ck-head"><div class="ck-who" data-fit>' +
      (art ? '<span class="ck-logo"><img src="' + escapeHTML(art) + '" alt="" onerror="this.parentNode.style.display=\'none\'"></span>' : '') +
      '<div class="ck-names"><b class="ck-name' + (name ? '' : ' is-airport') + '">' + escapeHTML(name || airport) + '</b>' +
      (name ? '<small class="ck-place">' + escapeHTML(airport) + '</small>' : '') + '</div></div>' +
      '<div class="ck-now" data-fit><b class="ck-clock">' + escapeHTML(context.clock.time) + '</b>' + (counters ? '<small class="ck-range">' + counters + '</small>' : '') + '</div></div>';
  }

  // The next departures, as many rows as stand in the module at a size read
  // from across a hall: the logo and the number, the city, the time, the gate
  // once it is known, and the status in the words of the boards.
  function flightAssignmentContent(module, context) {
    const own = airlineOf(module.props.airline);
    const airline = own || (context.checkin ? context.checkin.airline : null);
    const all = context.checkin ? context.checkin.departures : context.rows && context.rows.departures || [];
    const canvas = context.canvas || {};
    const tall = (module.layout && module.layout.h || 35) / 100 * (Number(canvas.height) || 1080);
    const slots = Math.min(CHECKIN_FLIGHTS_MAX, Math.max(1, Math.floor(tall / 78)));
    const rows = rowsOfAirline(all, airline).slice(0, slots);
    if (!rows.length) {
      if (context.rowsPending) return '<div class="ck-flights"></div>';
      return '<div class="ck-flights"><div class="fx-empty" data-fit>' + escapeHTML(T(context.feedDown ? 'feedUnavailable' : 'appNoDep', context)) + '</div></div>';
    }
    // a flight of an airline that has no logo says its name, unless the
    // header above does
    const named = !airline && rows.some(function (row) { return !airlineArt(airlineCode(row[0])); });
    const grid = 'grid-template-columns:1.6em 1.25fr ' + (named ? '1.5fr ' : '') + '2.3fr 1fr 1.15fr 2.1fr;font-size:' + (Math.min(44, Math.max(34, tall / slots * 0.44)) / 10).toFixed(2) + 'em';
    const cell = function (key, row) { return tableCell(key, row, context, module.id); };
    let body = rows.map(function (given) {
      // the feed writes AC659, the boards and the examples AC 659
      const row = given.slice();
      row[0] = String(row[0] || '').replace(/^([A-Z][A-Z0-9]|[0-9][A-Z])([0-9]{1,4}[A-Z]?)$/, '$1 $2');
      const gate = row[2] && row[2] !== '—' ? T('gateWord', context) + ' ' + row[2] : '';
      return '<div class="fx-row' + rowSceneClass(context, row[4]) + '" style="' + grid + '">' + cell('logo', row) + cell('flight', row) + (named ? cell('airline', row) : '') +
        cell('destination', row) + cell('time', row) +
        '<span class="fx-gate" data-field="gate" data-fit data-fit-group="' + escapeHTML(module.id + ':gate') + '">' + escapeHTML(gate) + '</span>' + cell('status', row) + '</div>';
    }).join('');
    for (let filler = rows.length; filler < slots; filler += 1) body += '<div class="fx-row fx-row-blank"></div>';
    return '<div class="ck-flights">' + body + '</div>';
  }

  // Each counter with its number and Open or Closed. They stand in one line
  // while each has room for the longest word, then in more lines.
  function counterStatusContent(module, context) {
    const range = counterRange(module.props);
    const closed = (Array.isArray(module.props.closedCounters) ? module.props.closedCounters : []).map(Number);
    const count = range.to - range.from + 1;
    const canvas = context.canvas || {};
    const layout = module.layout || {};
    const wide = (layout.w || 96) / 100 * (Number(canvas.width) || 1920);
    const tall = (layout.h || 18) / 100 * (Number(canvas.height) || 1080);
    const lines = Math.min(Math.ceil(count / Math.max(1, Math.floor(wide / 200))), Math.max(1, Math.floor(tall / 84)));
    const cells = [];
    for (let number = range.from; number <= range.to; number += 1) {
      const shut = closed.indexOf(number) !== -1;
      cells.push('<div class="ck-counter ' + (shut ? 'is-closed' : 'is-open') + '" data-fit data-fit-group="' + escapeHTML(module.id + ':counters') + '"><b>' + number + '</b><small>' +
        escapeHTML(T(shut ? 'counterClosed' : 'counterOpen', context)) + '</small></div>');
    }
    return '<div class="ck-counters' + (lines > 1 ? ' is-low' : '') + '" style="grid-template-columns:repeat(' + Math.ceil(count / lines) + ',minmax(0,1fr))">' + cells.join('') + '</div>';
  }

  function queueGuidanceContent(module, context) {
    if (module.props.body) return '<div class="mod-band" data-fit>' + resolveTokens(module.props.body, context) + '</div>';
    return context.editing ? '<div class="mod-band ck-example" data-fit>' + escapeHTML(TF('queueSample', context, { N: '…' })) + '</div>' : '';
  }

  // A line for the passengers. With nothing typed it greets and gives the day:
  // when check-in opens is the rule of each airline, so staff type it.
  function passengerMessageContent(module, context) {
    const title = module.props.title || T('greetBoard', context);
    const body = module.props.body || (module.props.title ? '' : context.clock && context.clock.date || '');
    return '<div class="mod-band" data-fit><b>' + resolveTokens(title, context) + '</b>' + (body ? '<span>' + resolveTokens(body, context) + '</span>' : '') + '</div>';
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
      case 'passenger-message': return passengerMessageContent(module, context);
      case 'airline-brand': return airlineBrandContent(module, context);
      case 'flight-assignment': return flightAssignmentContent(module, context);
      case 'counter-status': return counterStatusContent(module, context);
      case 'queue-guidance': return queueGuidanceContent(module, context);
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
    const visible = modules.filter(function (module) { return module.enabled !== false; });
    if (documentModel.family === 'checkin') context = checkinContext(visible, context);
    const picked = context.editing && visible.find(function (module) { return module.id === context.selectedId; });
    let html = backdropHTML(documentModel.canvas) + visible.map(function (module) { return moduleHTML(module, context); }).join('') + (picked ? frameHTML(picked) : '');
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
    canvasHTML,
    wxIconName,
    fitText,
    FIT_FLOOR
  };
});
