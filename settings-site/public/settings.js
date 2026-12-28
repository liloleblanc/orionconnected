/* ============================================================================
   SETTINGS - one page for every screen at an airport.

   Plain files on an address of their own (settings-site/wrangler.jsonc). All
   the rules about who may change what are on the server; this page only asks.

   SIX RULES THIS FILE KEEPS (tests/settings-page.test.js and
   tests/settings-french.test.js hold them):
   1. Nothing from the server is ever written as HTML. Every node is made by
      el() below, and words go in as text.
   2. A change sends its own field and no other, then compares what the server
      kept with what was sent. "Saved" is printed only when they agree.
   3. One press of Esc closes everything that is open, and so does the phone
      Back button. With nothing open, Esc goes back to the board, as the
      button at the top does, and asks first when something is not saved.
   4. Every choice offered is a value the server accepts and a board reads.
   5. A control that cannot reach every screen is not here. No "coming soon".
   6. The page speaks English and French. Our own words go through say(); a
      name, a file or a reason that came from the server never does, but for
      the few fixed reasons our own server writes (SERVER_SAYS).
   ========================================================================== */
(function (root, make) {
  'use strict';
  var page = make(root);
  if (typeof module === 'object' && module && module.exports) module.exports = page;
  else page.start();
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  // ── WHERE THINGS ARE ──────────────────────────────────────────────────────
  // The three addresses are also in _headers: the browser refuses any other.
  var API = 'https://fids-proxy.n-leblanc1984.workers.dev';
  var PICTURES = 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/';
  var BOARDS = 'https://fids.orionconnected.com/';
  // v24280 — how the rows get their colours: colours.js, loaded before this file
  var COLOURS = root.SETTINGS_COLOURS;

  // v24285 — what only a board does: a gate corrected by hand and test
  // flights, on a gate screen of the airport picked. With login in the
  // address the board opens its own sign-in box (the sign-in of this page
  // does not carry over to the boards).
  function gateDeskAddress(code) { return BOARDS + 'gids?ap=' + encodeURIComponent(code) + '&login'; }

  var SESSION_KEY = 'settings_session';
  var AIRPORT_KEY = 'settings_airport';
  // the language of this page, when someone picked one in this browser
  var LANGUAGE_KEY = 'settings_language';
  // which board this tab was opened from, for as long as the tab is open
  var FROM_KEY = 'settings_from';
  // The boards this page can go back to. An address says one of these names
  // and no more: it is never itself an address to go to.
  var BOARD_PAGES = { fids: 'fids', gids: 'gids', bids: 'bids' };

  // The server keeps each record in a store that takes one write a second.
  // checkMs: how often a page left open asks whether its sign-in still stands.
  // closeMs: how long a tab that was told to close may take to do so.
  var tuning = { writeGapMs: 1100, againMs: 1300, checkMs: 60000, closeMs: 300 };

  // ── THE TWO LANGUAGES OF THIS PAGE ────────────────────────────────────────
  // English and French, picked at the top of the page and on the sign-in box.
  // The English sentence is the key, and its French is in words-fr.js. One
  // with no French yet is shown in English.
  //
  // WHAT IS OURS AND WHAT IS NOT is marked where the word is written:
  //   say('Saved')                 our own words, said now
  //   say('Gate {gate}', { gate: g })   with a value, which is never looked up
  //   later('Remove {name}?', { name: n })   the same, for what stays on the
  //                                page: said each time it is drawn
  //   el('b', {}, s.name)          a plain text given to el() is written as it
  //                                is: a name, a code, a reason of the server
  // A value of later() that has words of ours in it, or the name of an airport,
  // is a function too (later(), placed(), named()): said once, it would stay in
  // the language it was said in.
  // button(), card(), choice(), finder(), note(), save() and the panels say
  // what they are given themselves. They take our words only: a sentence, or
  // later() when there is a value in it. A name alone is never given to them.
  // The labels in the lists below are ours too, and said where they are drawn.
  var LANGUAGES = [{ value: 'en', name: 'English' }, { value: 'fr', name: 'Français' }];
  var pageLang = 'en';

  function owns(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  /** A value, or what a function gives for it now. */
  function spoken(v) { return typeof v === 'function' ? v() : v; }
  /** Our own words in the language of the page, with each {name} filled in. */
  function say(english, values) {
    var french = pageLang === 'fr' ? root.SETTINGS_FR : null;
    var words = french && owns(french, english) ? french[english] : english;
    return values ? words.replace(/\{(\w+)\}/g, function (all, name) { return owns(values, name) ? String(spoken(values[name])) : all; }) : words;
  }
  /** The same, said when it is drawn: what is on the page follows the language. */
  function later(english, values) { return function () { return say(english, values); }; }
  /** Our words as the helpers take them, a sentence or later(), said now. */
  function ours(words) { return typeof words === 'function' ? words() : say(words || ''); }
  /** A sentence with nodes in it ({ link: el('a', ...) }), as el() takes it. */
  function sayWith(english, nodes) {
    return say(english).split(/(\{\w+\})/).map(function (part) {
      var name = part.slice(1, -1);
      return part.charAt(0) === '{' && owns(nodes, name) ? nodes[name] : part;
    });
  }
  /** One thing or more of them: two sentences, {n} in each. None of them counts as one in French. */
  function count(n, one, more, values) {
    var all = { n: n };
    Object.keys(values || {}).forEach(function (k) { all[k] = values[k]; });
    return say((pageLang === 'fr' ? n < 2 : n === 1) ? one : more, all);
  }
  /** Our words inside a sentence. In French only the first letter changes: a gate A4 keeps its A. */
  function small(words) { return pageLang === 'fr' ? words.charAt(0).toLowerCase() + words.slice(1) : words.toLowerCase(); }
  function smallFirst(words) { return words.charAt(0).toLowerCase() + words.slice(1); }
  /** The one picked in this browser, else the one the browser is in. */
  function firstLanguage() {
    try {
      var kept = root.localStorage.getItem(LANGUAGE_KEY);
      if (kept === 'en' || kept === 'fr') return kept;
    } catch (e) {}
    return /^fr([-_]|$)/i.test(String((root.navigator && root.navigator.language) || '')) ? 'fr' : 'en';
  }

  // ── WHAT CAN BE CHOSEN ────────────────────────────────────────────────────
  // Every airport whose boards run: FIDS_LIVE_AIRPORTS in fids-core.js. The
  // third word is its French name, where French has one of its own: the names
  // the homepage has (home.js). A province or a country goes after a comma in
  // both languages, because the code comes next in brackets.
  var AIRPORTS = [
    ['YXX', 'Abbotsford'], ['AUS', 'Austin'], ['BOS', 'Boston'], ['YYC', 'Calgary'],
    ['CLT', 'Charlotte'], ['YYG', 'Charlottetown'], ['ORD', 'Chicago O\'Hare'], ['YDF', 'Deer Lake'],
    ['DEN', 'Denver'], ['DTW', 'Detroit', 'Détroit'], ['DUB', 'Dublin'], ['EDI', 'Edinburgh', 'Édimbourg'],
    ['YEG', 'Edmonton'], ['YMM', 'Fort McMurray'], ['YFC', 'Fredericton'], ['YQX', 'Gander'],
    ['YHZ', 'Halifax'], ['YHM', 'Hamilton'], ['HBA', 'Hobart'], ['IAH', 'Houston Intercontinental'],
    ['YKA', 'Kamloops'], ['MCI', 'Kansas City'], ['YLW', 'Kelowna'], ['LAS', 'Las Vegas'],
    ['LHR', 'London Heathrow', 'Londres Heathrow'], ['MIA', 'Miami'], ['MSP', 'Minneapolis'], ['YQM', 'Moncton'],
    ['YHU', 'Montréal Métropolitain'], ['YUL', 'Montréal-Trudeau'], ['MSY', 'New Orleans', 'La Nouvelle-Orléans'], ['JFK', 'New York Kennedy'],
    ['LGA', 'New York LaGuardia'], ['EWR', 'Newark'], ['MCO', 'Orlando'], ['YOW', 'Ottawa'],
    ['PHL', 'Philadelphia', 'Philadelphie'], ['PHX', 'Phoenix'], ['PDX', 'Portland, Oregon'], ['YXS', 'Prince George'],
    ['YQB', 'Québec City', 'Québec'], ['RDU', 'Raleigh-Durham'], ['YQR', 'Regina'], ['KEF', 'Reykjavik Keflavik'],
    ['YSJ', 'Saint John'], ['SLC', 'Salt Lake City'], ['SAN', 'San Diego'], ['SFO', 'San Francisco'],
    ['YXE', 'Saskatoon'], ['SEA', 'Seattle'], ['YYT', 'St. John\'s'], ['SYD', 'Sydney, Australia', 'Sydney, Australie'],
    ['YQY', 'Sydney, Nova Scotia', 'Sydney, Nouvelle-Écosse'], ['TPA', 'Tampa'], ['YQT', 'Thunder Bay'], ['YTZ', 'Toronto Billy Bishop'],
    ['YYZ', 'Toronto Pearson'], ['YYJ', 'Victoria'], ['DCA', 'Washington Reagan'], ['IAD', 'Washington Dulles'],
    ['YZF', 'Yellowknife'], ['ZRH', 'Zurich']
  ];
  var HOME_AIRPORT = 'YQM';

  // v24285 — Orlando has the bottom card too: the live Earth is drawn over its
  // own picture there as everywhere (fids-earth.js), and Classic switches it off.

  // The looks the boards accept (_ALLOWED_THEMES, fids-core.js). `paint` is
  // what flight-display.css and display-overrides.css give each one. Since
  // v24280 none is offered in Colours (a pick there is a set of colours of its
  // own): an airport that has one keeps it until a pick replaces it, and the
  // night look still names them.
  var THEMES = [
    { value: 'tus-teal', label: 'Teal', paint: { bg: '#0d4d8b', rowOdd: '#1e7eb8', rowEven: '#2da4c4', text: '#ffffff', hdrText: '#ffffff' } },
    { value: 'tus-teal-deep', label: 'Deep teal', paint: { bg: '#0a5563', rowOdd: '#117c8a', rowEven: '#2da4c4', text: '#ffffff', hdrText: '#ffffff' } },
    { value: 'mist', label: 'Mist (light)', paint: { bg: '#c7d2dd', rowOdd: '#e7e3dd', rowEven: '#ddd7d0', text: '#16283c', hdrText: '#ffffff' } },
    { value: 'custom', label: 'Your own colours', paint: null }
  ];
  // v24280 — the four colours picked by hand in Colours (My own colours), and
  // where a kept colour set has each. The sets are older than the card: each
  // has seven colours (COLOUR_KEYS), of which the boards stopped drawing
  // `accent` and `hdr` long ago.
  var COLOUR_PARTS = [
    { key: 'odd', kept: 'rowOdd', label: 'First row, third row and so on' },
    { key: 'even', kept: 'rowEven', label: 'Second row, fourth row and so on' },
    { key: 'words', kept: 'text', label: 'Words in the rows' },
    { key: 'head', kept: 'bg', label: 'Column titles' }
  ];
  var COLOUR_KEYS = ['accent', 'hdr', 'hdrText', 'bg', 'rowOdd', 'rowEven', 'text'];
  var UNSEEN_COLOURS = { accent: '#2cb8d3', hdr: '#0e6cb5' };

  // BULK_FONT_KEYS in the server; the families are _fontStacks in fids-core.js.
  var FONTS = [
    // v24298 - Orion Nord is the usual face (FIDS_DEFAULT_FONT_KEY in fids-core.js)
    { group: 'Orion Nord', items: [
      { value: 'orion-nord', label: 'Orion Nord (the usual)', family: "'Orion Nord Text'" }] },
    { group: 'Bricolage Grotesque', wide: true, items: [
      { value: 'bricolage', label: 'Bricolage Grotesque', step: 'The usual width', family: "'Bricolage Grotesque'" },
      { value: 'bricolage-semicond', label: 'Bricolage, a little narrower', step: 'A little narrower', family: "'Bricolage Grotesque SemiCond'" },
      { value: 'bricolage-cond', label: 'Bricolage, narrow', step: 'Narrow', family: "'Bricolage Grotesque Cond'" }] },
    { group: 'Possibility', items: [
      { value: 'possibility', label: 'Possibility', family: "'Bricolage Grotesque'", notDrawn: true }] },
    // v24298 - a face drawn for this project, served from private storage on
    // the boards' own site only, so this page cannot draw it
    { group: 'AC Heritage 1965', items: [
      { value: 'ac-heritage', label: 'AC Heritage 1965', family: "'Orion Nord Text'", notDrawn: true }] },
    { group: 'AC Nord Display', items: [
      { value: 'ac-nord-display', label: 'AC Nord Display', step: 'The usual weights', family: "'AC Nord Display'" },
      { value: 'ac-nord-display-regular', label: 'AC Nord Display, regular', step: 'Regular', family: "'AC Nord Display Regular'" },
      { value: 'ac-nord-display-medium', label: 'AC Nord Display, medium', step: 'Medium', family: "'AC Nord Display Medium'" },
      { value: 'ac-nord-display-bold', label: 'AC Nord Display, bold', step: 'Bold', family: "'AC Nord Display Bold'" },
      { value: 'ac-nord-display-heavy', label: 'AC Nord Display, heavy', step: 'Heavy', family: "'AC Nord Display Heavy'" }] },
    { group: 'AC Nord Text', items: [
      { value: 'ac-nord-text', label: 'AC Nord Text', step: 'The usual weights', family: "'AC Nord Text'" },
      { value: 'ac-nord-text-light', label: 'AC Nord Text, light', step: 'Light', family: "'AC Nord Text Light'" },
      { value: 'ac-nord-text-regular', label: 'AC Nord Text, regular', step: 'Regular', family: "'AC Nord Text Regular'" },
      { value: 'ac-nord-text-italic', label: 'AC Nord Text, italic', step: 'Italic', family: "'AC Nord Text Italic'" },
      { value: 'ac-nord-text-medium', label: 'AC Nord Text, medium', step: 'Medium', family: "'AC Nord Text Medium'" },
      { value: 'ac-nord-text-bold', label: 'AC Nord Text, bold', step: 'Bold', family: "'AC Nord Text Bold'" },
      { value: 'ac-nord-text-heavy', label: 'AC Nord Text, heavy', step: 'Heavy', family: "'AC Nord Text Heavy'" }] },
    { group: 'Cabinet Grotesk', items: [
      { value: 'cabinet', label: 'Cabinet Grotesk', step: 'The usual weights', family: "'Cabinet Grotesk'" },
      { value: 'cabinet-light', label: 'Cabinet Grotesk, light', step: 'Light', family: "'Cabinet Grotesk Light'" },
      { value: 'cabinet-medium', label: 'Cabinet Grotesk, medium', step: 'Medium', family: "'Cabinet Grotesk Medium'" },
      { value: 'cabinet-bold', label: 'Cabinet Grotesk, bold', step: 'Bold', family: "'Cabinet Grotesk Bold'" },
      { value: 'cabinet-extrabold', label: 'Cabinet Grotesk, extra bold', step: 'Extra bold', family: "'Cabinet Grotesk Extrabold'" },
      { value: 'cabinet-black', label: 'Cabinet Grotesk, black', step: 'Black', family: "'Cabinet Grotesk Black'" }] }
  ];
  // `same`: other stored words for the same choice (nothing stored yet counts).
  var ROW_SIZES = [
    { value: 'small', label: 'Small', same: [''], px: 36 },
    { value: 'medium', label: 'Medium', px: 42 },
    { value: 'large', label: 'Large', px: 48 }
  ];
  var WEATHER_ICONS = [
    { value: '', label: 'Day and night', same: ['daynight'] },
    { value: 'classic', label: 'Classic' },
    { value: 'colour', label: 'Colour' },
    { value: 'solid', label: 'Solid' }
  ];
  var FLOORS = [
    { value: '', label: 'Earth, now', same: ['earth'] },
    { value: 'classic', label: 'Classic' }
  ];
  // v24277 — how often a video plays on the gate screens (videoEvery in the
  // airport record; fidsVideoEvery in fids-core.js reads the same values, and
  // the Display menu of the boards offers them with the same words).
  var VIDEO_EVERY = [
    { value: 'always', label: 'Every round' },
    { value: '10', label: 'One every 10 minutes' },
    { value: '', label: 'One every 15 minutes (usual)', same: ['15'] },
    { value: '30', label: 'One every 30 minutes' },
    { value: '60', label: 'One an hour' },
    { value: 'off', label: 'No videos' }
  ];
  // The airport logo in the band: Large is the whole room the band has for it.
  var LOGO_SIZES = [
    { value: 'large', label: 'Large', same: [''] },
    { value: 'medium', label: 'Medium' },
    { value: 'small', label: 'Small' }
  ];
  var AIRLINE_COLUMN = [
    { value: 'full', label: 'Logo and name' },
    { value: 'emblem', label: 'Logo only' }
  ];
  var FLIGHT_NUMBERS = [
    { value: false, label: 'With the airline code: AC1606' },
    { value: true, label: 'Without: 1606' }
  ];
  var WEATHER_COLUMN = [
    { value: false, label: 'Show it' },
    { value: true, label: 'Hide it' }
  ];
  // v24234 — THE NIGHT LOOK (dayNight in the airport record): one look by
  // day and one by night, each starting at a time of the airport (fidsDayNight
  // and _fidsDayNightPeriod in fids-core.js). The empty look is the one
  // chosen in Colours. The server takes these values only (DAY_NIGHT_LOOKS,
  // fids-proxy.js).
  var DAY_NIGHT_LOOKS = [
    { value: '', label: 'The one in Colours' },
    { value: 'tus-teal', label: 'Teal' },
    { value: 'tus-teal-deep', label: 'Deep teal' },
    { value: 'mist', label: 'Mist (light)' },
    { value: 'custom', label: 'Your own colours' }
  ];
  var DAY_NIGHT_ON = [
    { value: false, label: 'Off: one look all day' },
    { value: true, label: 'On: a day look and a night look' }
  ];
  var CLOCK = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  var DAY_NIGHT_START = { enabled: false, day: '', night: 'tus-teal-deep', dayStart: '07:00', nightStart: '19:00' };
  // v24234 — THE READY-MADE MESSAGES FOR THE SCROLLING BAR (tickerMessages in
  // the airport record). Only the ids are saved: the boards have the words of
  // each one in all nine of their languages (the tickerPick entries of
  // board-strings.js) and show them in their own, and the server takes no
  // other id and no words (TICKER_MESSAGE_IDS, fids-proxy.js). The three
  // lists are held together by tests/airport-ticker-night.test.js. What is
  // here is what the page shows; the order is the order on the boards.
  var TICKER_MESSAGES = [
    { value: 'welcome-city', label: 'Welcome to the city', more: 'With the name of the city, in each language' },
    { value: 'winter-delays', label: 'Winter weather may cause delays. Please check your flight status.' },
    { value: 'de-icing', label: 'Aircraft de-icing may delay departures.' },
    { value: 'flight-delays', label: 'Some flights may be delayed. Please check with your airline.' },
    { value: 'security-time', label: 'Please allow extra time for security screening.' },
    { value: 'belongings-check', label: 'Before you leave, please check that you have all your belongings.' },
    { value: 'thanks-patience', label: 'Thank you for your patience.' },
    { value: 'pleasant-journey', label: 'We wish you a pleasant journey.' }
  ];
  var SCREEN_BOARDS = [
    { value: 'fids', label: 'Departures and arrivals' },
    { value: 'gids', label: 'Gate' },
    { value: 'bids', label: 'Baggage' },
    { value: 'checkin', label: 'Check-in' },   // v24278
    { value: 'traffic', label: 'Air traffic' }   // v24285: TRAFFIC_AIRPORTS only
  ];
  // v24285 — the airports with an air traffic screen (traffic.html): the same
  // list as _TRAFFIC_AIRPORTS in fids-core.js and SCREEN_TRAFFIC_AIRPORTS in
  // the server (tests/settings-moved-from-boards.test.js holds them equal).
  var TRAFFIC_AIRPORTS = { YQM: true };
  // v24285 — which flights a departures and arrivals TV shows (flights in
  // screenChoicesOf, the worker; fidsScreenChoices.flights in host-airport.js):
  // all, one terminal, one airline or one kind, as Show only on a board.
  var SCREEN_FLIGHTS = [
    { value: '', label: 'All flights' },
    { value: 'terminal', label: 'One terminal' },
    { value: 'airline', label: 'One airline' },
    { value: 'region', label: 'One kind of flight' }
  ];
  var SCREEN_REGIONS = [
    { value: 'dom', label: 'Domestic' },
    { value: 'trans', label: 'Transborder' },
    { value: 'intl', label: 'International' },
    { value: 'dom,trans', label: 'Domestic and transborder' }
  ];
  // v24231 — what one TV can do differently from the others: the values the
  // server takes for a screen's own choices (screenChoicesOf in the worker),
  // the ones the boards read (fidsScreenChoices in host-airport.js).
  var SCREEN_LANGS = [
    { value: 'en', label: 'English' }, { value: 'fr', label: 'French' }, { value: 'es', label: 'Spanish' },
    { value: 'de', label: 'German' }, { value: 'it', label: 'Italian' }, { value: 'pt', label: 'Portuguese' },
    { value: 'ja', label: 'Japanese' }, { value: 'zh', label: 'Chinese' }, { value: 'ar', label: 'Arabic' }
  ];
  // v24242 — THE BOARD LANGUAGES OF THE WHOLE AIRPORT (langs in the airport
  // record): one or two of the nine, the first the main one. Each is shown by
  // its own name, the one the boards give it (BoardStrings.META). The server
  // takes these codes only (airportLangsOf, fids-proxy.js).
  var BOARD_LANGS = [
    { value: 'en', label: 'English' }, { value: 'fr', label: 'Français' }, { value: 'es', label: 'Español' },
    { value: 'de', label: 'Deutsch' }, { value: 'it', label: 'Italiano' }, { value: 'pt', label: 'Português' },
    { value: 'ja', label: '日本語' }, { value: 'zh', label: '中文' }, { value: 'ar', label: 'العربية', dir: 'rtl' }
  ];
  // The airports of Québec: French is one of their board languages and comes
  // first. The same list as FR_FIRST in board-strings.js and SCREEN_FR_FIRST
  // in the server (tests/airport-board-languages.test.js holds the three equal).
  var QUEBEC = [
    'YUL', 'YQB', 'YHU', 'YRJ', 'YMX', 'YMY', 'YBG', 'YVO', 'YZV', 'YUY', 'YGP',
    'YGL', 'YGW', 'YKQ', 'YPX', 'YVP', 'YHR', 'YNA', 'YBC', 'YTF', 'AKV', 'YIK',
    'YZG', 'YQC', 'YKG', 'XGR',
    'SSQ', 'YAH', 'YAR', 'YAU', 'YBJ', 'YBX', 'YDO', 'YEY', 'YFE', 'YFG', 'YGR',
    'YGV', 'YIF', 'YJN', 'YKL', 'YKU', 'YLP', 'YLQ', 'YLS', 'YME', 'YML', 'YMT',
    'YMW', 'YNC', 'YND', 'YNM', 'YNS', 'YOI', 'YPH', 'YPJ', 'YPN', 'YRI', 'YRQ',
    'YSC', 'YTM', 'YTQ', 'YUD', 'YVB', 'YWB', 'YWQ', 'YXK', 'YYY', 'ZBM', 'ZEM',
    'ZGS', 'ZKG', 'ZLT', 'ZTB'
  ];
  // The languages of a board when its airport has none of its own
  // (defaultLangs in board-strings.js): French then English in Québec,
  // English then Spanish at these airports, English then French elsewhere.
  var ENGLISH_SPANISH = [
    'MCO', 'MIA', 'FLL', 'TPA', 'ATL', 'JFK', 'BOS', 'ORD', 'DFW', 'LAX', 'SFO', 'SEA', 'CUN', 'SJU',
    'LPB', 'VVI', 'CBB', 'SRZ', 'UYU', 'TJA', 'SRE', 'POI', 'TDD', 'CIJ', 'RIB', 'GYA', 'BVL'
  ];
  var SCREEN_VIEWS = [
    { value: '', label: 'Both, taking turns' },
    { value: 'dep', label: 'Departures only' },
    { value: 'arr', label: 'Arrivals only' }
  ];
  // v24285 — no turn is the tick box under it left off
  var SCREEN_TURNS = [
    { value: 'up', label: 'Upright' },
    { value: '90', label: 'Turned right' },
    { value: '270', label: 'Turned left' }
  ];
  var SCREEN_BLOCKS = [
    { value: 'aircraft', label: 'Aircraft' },
    { value: 'media', label: 'Advertisement' },
    { value: 'map', label: 'Map and weather' }
  ];
  // v24246 — the background of a gate TV (bg in screenChoicesOf, the worker;
  // fidsScreenChoices in host-airport.js). Custom takes up to
  // SCREEN_BG_PICS_MAX pictures of the library, which take turns in the order
  // picked. The server and the boards also know a bag row size for a baggage
  // TV (bagSize), but this page offers none: the belt sign of today (bidsv3)
  // sizes its rows by the width of the list, not by a size, so the choice
  // would change nothing on the TV. It comes here once the belt sign follows
  // a size. v24285 — Airline scenes is offered no more: the board drew a
  // plain dark background with it at an empty gate. A TV that has it saved
  // is read as City photo, and saved so on its next save.
  var SCREEN_BGS = [
    { value: '', label: 'As the TV has it' },
    { value: 'photo', label: 'City photo' },
    { value: 'custom', label: 'Pictures from the library' }
  ];
  var SCREEN_BG_PICS_MAX = 12;
  var ROLES = [
    { value: 'admin', label: 'Admin' },
    { value: 'operator', label: 'Manager' },
    { value: 'viewer', label: 'User' }
  ];
  var MEDIA_KINDS = [
    { value: 'ads', label: 'Gate screen ads' },
    { value: 'airport-logo', label: 'Airport logos' },
    { value: 'airline-logo', label: 'Airline logos' },
    { value: 'background', label: 'Backgrounds' }
  ];
  // What an upload can be for: each kind of the library (v24247). All four
  // are used on this page (v24285): an ad by airline, an airport logo under
  // Airport, an airline logo in its own window, a background in Screens.
  // Pictures only, but for an ad.
  var UPLOAD_KINDS = [
    { value: 'ads', label: 'A gate screen ad' },
    { value: 'airport-logo', label: 'An airport logo' },
    { value: 'airline-logo', label: 'An airline logo' },
    { value: 'background', label: 'A background' }
  ];
  var UPLOADED_WORDS = {
    ads: 'Pick an airline above to play it.',
    'airport-logo': 'Pick it under Airport, Airport logo.',
    'airline-logo': 'Open it to pick the airline it stands for.',
    background: 'Pick it in Screens, Change, Background.'
  };
  var LIMITS = { logo: 5, image: 25, video: 100, svg: 5 };   // megabytes, as the server has them
  // How one airline list of ads plays (mode in /api/media-assignments, read
  // by the gate screens: fidsAdSlotPlan in fids-core.js).
  var AD_MODES = [
    { value: 'rotate', label: 'Take turns' },
    { value: 'single', label: 'One ad only' }
  ];
  // Time on screen, in seconds, as the server keeps it (mediaPlaybackProblem).
  var AD_SECONDS = { least: 3, most: 600, usual: 22 };
  // The most cities one ad may be kept to (playback.to, MEDIA_CITIES_MAX there).
  var AD_CITIES_MOST = 20;
  // What a file may be, as the server takes it (UPLOAD_USES in
  // workers/fids-proxy.js, which reads the kind from the file itself, v24251):
  // pictures for everything, videos for ads only, an SVG for a logo only.
  var PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  var SVG_TYPE = 'image/svg+xml';
  var VIDEO_TYPES = ['video/mp4', 'video/webm'];
  /** The types a file for this kind may be. `kind`: one of UPLOAD_KINDS, or
   *  'logo' for the logo uploaded on the Airport card. */
  function fileTypes(kind) {
    if (kind === 'ads') return PICTURE_TYPES.concat(VIDEO_TYPES);
    return /logo$/.test(kind) ? PICTURE_TYPES.concat([SVG_TYPE]) : PICTURE_TYPES.slice();
  }
  /** What a file for this kind may be, in a hint under its button. */
  // v24285 — the kinds only: the file window greys out every other kind, and
  // a file too big is told so with its size (fileProblem)
  function fileWords(kind) {
    if (kind === 'ads') return say('PNG, JPEG, WebP, GIF, MP4 or WebM.');
    return say(/logo$/.test(kind) ? 'PNG, JPEG, WebP, GIF or SVG.' : 'PNG, JPEG, WebP or GIF.');
  }

  // Names for the ads list. A code that is not here is shown as a code.
  var AIRLINES = [
    ['A3', 'Aegean'], ['EI', 'Aer Lingus'], ['AM', 'Aeromexico'], ['AC', 'Air Canada'], ['RV', 'Air Canada Rouge'],
    ['YN', 'Air Creebec'], ['AF', 'Air France'], ['NZ', 'Air New Zealand'], ['4N', 'Air North'], ['TS', 'Air Transat'],
    ['AS', 'Alaska'], ['G4', 'Allegiant'], ['AA', 'American'], ['NH', 'ANA'], ['OZ', 'Asiana'],
    ['OS', 'Austrian'], ['AV', 'Avianca'], ['MX', 'Breeze'], ['BA', 'British Airways'], ['SN', 'Brussels Airlines'],
    ['MO', 'Calm Air'], ['5T', 'Canadian North'], ['BW', 'Caribbean'], ['CX', 'Cathay Pacific'], ['9M', 'Central Mountain Air'],
    ['DE', 'Condor'], ['CM', 'Copa'], ['DL', 'Delta'], ['U2', 'easyJet'], ['EK', 'Emirates'],
    ['EY', 'Etihad'], ['EW', 'Eurowings'], ['BR', 'EVA Air'], ['AY', 'Finnair'], ['F8', 'Flair'],
    ['F9', 'Frontier'], ['HA', 'Hawaiian'], ['IB', 'Iberia'], ['FI', 'Icelandair'], ['AZ', 'ITA'],
    ['JL', 'Japan Airlines'], ['LS', 'Jet2'], ['B6', 'JetBlue'], ['JQ', 'Jetstar'], ['KL', 'KLM'],
    ['KE', 'Korean Air'], ['LA', 'LATAM'], ['LO', 'LOT'], ['LH', 'Lufthansa'], ['DY', 'Norwegian'],
    ['8P', 'Pacific Coastal'], ['PB', 'PAL Airlines'], ['P6', 'Pascan'], ['PD', 'Porter'], ['QF', 'Qantas'],
    ['QR', 'Qatar Airways'], ['FR', 'Ryanair'], ['SK', 'SAS'], ['SQ', 'Singapore Airlines'], ['WN', 'Southwest'],
    ['NK', 'Spirit'], ['SY', 'Sun Country'], ['LX', 'Swiss'], ['TP', 'TAP'], ['TK', 'Turkish'],
    ['UA', 'United'], ['VS', 'Virgin Atlantic'], ['VB', 'VivaAerobus'], ['Y4', 'Volaris'], ['WS', 'WestJet']
  ];

  // v24285 — the list for every airline (every in /api/media-assignments),
  // kept on this page beside the airlines under a key no airline can have.
  var EVERY = '*';

  // Codes a screen shows: six characters, never I, O, 0 or 1.
  var SCREEN_CODE = /^[A-HJ-NP-Z2-9]{6}$/;
  var GATE = /^[A-Z]?[0-9]{1,3}[A-Z]?$/;
  var BELT = /^[A-Z0-9]{1,3}(-[A-Z0-9]{1,3})?$/;
  var HEX = /^#[0-9a-f]{6}$/i;

  // ── WORDS ─────────────────────────────────────────────────────────────────
  var SOON = 'Screens change within 2 minutes.';
  var TABLE_BOARDS = 'the departures and arrivals boards';
  // v24285 — the airport logo is on every board but the gates (the baggage
  // and air traffic bands follow it too: display-overrides.css)
  var LOGO_BOARDS = 'the departures, arrivals, baggage, check-in and air traffic boards';

  // WHAT OUR OWN SERVER WRITES, WORD FOR WORD. The reason of a refusal is shown
  // as the server gave it, but these are fixed sentences of our own
  // (workers/fids-proxy.js), so they have French too. {what} is one of
  // SERVER_WHATS. One that is not here is shown as it came.
  var SERVER_SAYS = [
    'second source; stream 1 is pinned here',          // an airport that never goes into dry dock by itself (FEED_NO_AUTODOCK)
    'Config unreadable — left alone',                  // the font of one airport among many (_bfReadAirport)
    // a file it does not take (uploadRefused, uploadCheck)
    'An ad must be a PNG, JPEG, WebP or GIF picture, or an MP4 or WebM video, and this file is {what}',
    'A background must be a PNG, JPEG, WebP or GIF picture, and this file is {what}',
    'A logo must be a PNG, JPEG, WebP, GIF or SVG picture, and this file is {what}',
    'An ad must be a PNG, JPEG, WebP or GIF picture, or an MP4 or WebM video, and an SVG picture can only be a logo',
    'A background must be a PNG, JPEG, WebP or GIF picture, and an SVG picture can only be a logo',
    'An SVG logo must be plain text (UTF-8), and this one is not',
    'An SVG logo must be a plain drawing, and this one holds {what}'
  ];
  var SERVER_WHATS = [
    // what a file is instead (uploadKindOf)
    'not one', 'a video', 'a QuickTime (MOV) video', 'a Matroska (MKV) video', 'an AVI video', 'a 3GP phone video', 'a sound file',
    'a HEIC or AVIF picture', 'a TIFF picture', 'a PDF or Illustrator (AI) file', 'a Photoshop (PSD) file', 'an EPS (PostScript) file',
    'a ZIP package', 'a compressed (gzip) file', 'a web page',
    // what an SVG holds that a plain drawing does not (svgTrouble)
    'a script', 'a link to another file', 'an event handler (onload, onclick and the like)', 'an embedded page or object',
    'a foreignObject (Illustrator editing data or a piece of a web page)', 'a piece of a web page (XHTML)', 'an entity declaration (<!ENTITY>)'
  ];
  /** A reason of the server, said now: ours when it is one of those above, else in the words it gave. */
  function serverReason(reason) {
    for (var i = 0; i < SERVER_SAYS.length; i++) {
      var known = SERVER_SAYS[i], at = known.indexOf('{what}');
      if (at === -1 && known === reason) return say(known);
      if (at !== -1 && reason.slice(0, at) === known.slice(0, at) && SERVER_WHATS.indexOf(reason.slice(at)) !== -1) return say(known, { what: say(reason.slice(at)) });
    }
    return reason;
  }

  /** The name of an airport in the language of the page. */
  function airportName(code) {
    for (var i = 0; i < AIRPORTS.length; i++) if (AIRPORTS[i][0] === code) return (pageLang === 'fr' && AIRPORTS[i][2]) || AIRPORTS[i][1];
    return '';
  }
  function place(code) {
    var n = airportName(code);
    return n ? n + ' (' + code + ')' : String(code || '');
  }
  /** The same two for later(): the name follows the language of the page. */
  function named(code) { return function () { return airportName(code); }; }
  function placed(code) { return function () { return place(code); }; }
  /** Several airports, for later() too. */
  function allPlaced(codes) { return function () { return codes.map(place).join(', '); }; }
  /** The airports (those `may` says yes to) to pick from: the code, the name in
   *  the language of the page, and the other name, which finds it too. */
  function airportChoices(may) {
    var list = AIRPORTS.filter(function (a) { return !may || may(a[0]); }).map(function (a) {
      var name = airportName(a[0]);
      return [a[0], name, name === a[1] ? a[2] || '' : a[1]];
    });
    return pageLang === 'fr' ? list.sort(function (a, b) { return a[1].localeCompare(b[1], 'fr'); }) : list;
  }
  function airlineName(code) {
    if (code === EVERY) return say('Every airline');
    for (var i = 0; i < AIRLINES.length; i++) if (AIRLINES[i][0] === code) return AIRLINES[i][1] + ' (' + code + ')';
    return String(code || '');
  }
  /** The same, as a value of later(): the list for every airline is said in
   *  the language of the page when the line is shown, not when it was made. */
  function airlineOf(code) { return code === EVERY ? function () { return say('Every airline'); } : airlineName(code); }
  /** v24285 — where an ad plays: the airlines that have it, and the list for
   *  every airline said as what it is, not as one more airline. */
  function usedWords(used) {
    var named = used.filter(function (c) { return c !== EVERY; }).map(airlineName).join(', '), every = used.indexOf(EVERY) !== -1;
    if (named && every) return say('Plays on the gate screens of {airlines}, and where an airline has no ads of its own.', { airlines: named });
    if (every) return say('Plays where an airline has no ads of its own.');
    return named ? say('Plays on the gate screens of {airlines}.', { airlines: named }) : say('No airline plays it.');
  }
  /** The label of a value as it is in its list (English), or ''. */
  function labelOf(list, value) {
    for (var i = 0; i < list.length; i++) if (list[i].value === value) return list[i].label;
    return '';
  }
  function sayLabel(list, value) { return say(labelOf(list, value)); }
  function fontLabel(key) {
    if (!key) return sayLabel(FONTS[0].items, 'orion-nord');
    for (var i = 0; i < FONTS.length; i++) {
      var l = sayLabel(FONTS[i].items, key);
      if (l) return l;
    }
    return say('A font this page does not offer');
  }
  function tidy(text) { return String(text == null ? '' : text).replace(/\s+/g, ' ').trim(); }

  /** Some boards at an airport, in our words: boardsAt(TABLE_BOARDS, 'YQM'). */
  function boardsAt(boards, code) { return later('{boards} at {airport}', { boards: later(boards), airport: placed(code) }); }
  /** The line of a change that was kept; where and when are said already. */
  function savedLine(where, when) { return say('Saved for {where}. {when}', { where: where, when: when || say(SOON) }); }

  /** What an answer means. `status` 0 is no answer at all. */
  function outcome(status) {
    if (status >= 200 && status < 300) return 'ok';
    if (status === 401) return 'signed-out';
    if (status === 403) return 'not-admin';
    if (!status) return 'network';
    if (status >= 500) return 'server';
    return 'refused';
  }
  /** The line under a control when a change was not kept, in our words (a
   *  sentence, or later()). `airport`: the change was to the look or the
   *  screens of this airport, which a Manager of it may make too. `reason` is
   *  the server's own, and stays in the words it gave (but SERVER_SAYS). */
  function notSavedLine(status, reason, airport) {
    switch (outcome(status)) {
      case 'signed-out': return 'Not saved: you were signed out. Sign in again; your change is kept and sent again.';
      case 'not-admin': return airport ? later('Not saved: only an Admin, or a Manager of {airport}, can change this.', { airport: placed(airport) }) : 'Not saved: only an Admin can change this.';
      case 'network': return 'Not saved: cannot reach the server. Check the connection, then press Save again.';
      case 'server': return 'Not saved: something went wrong on the server. Try again in a minute.';
      case 'ok': return 'Not saved: the server answered, but it did not keep this change. Try again.';
      default:
        if (status === 413) { reason = tidy(reason).replace(/[.]+$/, ''); return function () { return say('Not saved: the file is too big.') + (reason ? ' ' + reason + '.' : ''); }; }
        // v24251 — a file the server would not take says why, in a sentence
        if (status === 415 && tidy(reason)) { reason = tidy(reason).replace(/[.]+$/, ''); return later('Not saved: {reason}', { reason: function () { return smallFirst(serverReason(reason)) + '.'; } }); }
        if (status === 404) return 'Not saved: it is not there any more. Reload the page.';
        reason = tidy(reason).replace(/[.]+$/, '');
        return reason ? later('Not saved: the server refused it ({reason}).', { reason: reason }) : 'Not saved: the server refused it.';
    }
  }
  /** Why a file was not sent, or a pick not kept: our words, after Not saved. */
  function notSaved(problem) { return later('Not saved: {reason}', { reason: function () { return smallFirst(ours(problem)); } }); }
  /** Why something could not be read, said now. `what`: in our words. */
  function notReadLine(what, status) {
    var it = { what: ours(what) };
    switch (outcome(status)) {
      case 'not-admin': return say('Only an Admin can see {what}.', it);
      case 'network': return say('Cannot read {what}: the server cannot be reached.', it);
      default: return say('Cannot read {what}: something went wrong on the server.', it);
    }
  }

  function when(value) {
    var t = typeof value === 'number' ? value : Date.parse(value || '');
    if (!isFinite(t) || !t) return '';
    try {
      return new Date(t).toLocaleString(pageLang + '-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    } catch (e) { return ''; }
  }

  // ── VALUES FROM THE SERVER ARE NOT TRUSTED ────────────────────────────────
  function hex(value, otherwise) { return HEX.test(String(value || '')) ? String(value).toLowerCase() : (otherwise || ''); }
  /** A picture or video address, only when it is in our own storage. */
  function pictureUrl(value) {
    var u = String(value || '');
    if (u.indexOf(PICTURES) !== 0 || /[\s"'<>\\]/.test(u)) return '';
    return u;
  }
  function plainObject(v) { return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}; }
  function sameThing(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    var ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every(function (k) { return sameThing(a[k], b[k]); });
  }
  /** One of `list`'s values for whatever is stored, else the first. */
  function pick(list, stored) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].value === stored) return list[i].value;
      if (list[i].same && list[i].same.indexOf(stored) !== -1) return list[i].value;
    }
    return list[0].value;
  }
  function colourSet(raw) {
    var c = plainObject(raw), out = {};
    COLOUR_KEYS.forEach(function (k) { var v = hex(c[k]); if (v) out[k] = v; });
    return out;
  }
  /** A whole set of seven, the gaps filled from a look and the two unseen ones. */
  function fullColours(raw, look) {
    var have = colourSet(raw), out = {};
    COLOUR_KEYS.forEach(function (k) { out[k] = have[k] || (look && look[k]) || UNSEEN_COLOURS[k] || '#ffffff'; });
    return out;
  }
  function presetsOf(cfg) {
    var list = cfg && Array.isArray(cfg.presets) ? cfg.presets : [];
    return list.filter(isSet);
  }
  function isSet(p) { return !!(p && typeof p === 'object' && p.id && typeof p.id === 'string' && p.colors && typeof p.colors === 'object'); }
  /** The set already called this, whatever its capitals and accents, or null (v24247). */
  function setCalled(sets, name) { return sets.filter(function (p) { return fold(tidy(p.name)) === fold(name); })[0] || null; }
  // v24247 — A REPEATED SET is one with the same name, written the same way,
  // and the same seven colours as a set before it in the list (the old menu
  // kept some twice and more). The first of each stays.
  function setKey(p) { var c = colourSet(p.colors); return tidy(p.name) + '|' + COLOUR_KEYS.map(function (k) { return c[k] || ''; }).join(','); }
  function withoutRepeats(list) {
    var seen = {};
    return list.filter(function (p) {
      if (!isSet(p)) return true;
      var k = setKey(p);
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }
  function repeatsIn(list) { return list.length - withoutRepeats(list).length; }

  // The boards never draw words that cannot be read on their row: below 3:1
  // they take white or black instead (_fidsInk, fids-core.js). The sample does
  // the same, and says so.
  function luminance(colour) {
    var m = HEX.test(colour) ? colour.slice(1) : 'ffffff';
    var f = [0, 2, 4].map(function (i) {
      var v = parseInt(m.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
  }
  function contrast(a, b) {
    var x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  function readable(words, ground) {
    if (contrast(words, ground) >= 3) return words;
    return luminance(ground) > 0.45 ? '#111111' : '#ffffff';
  }

  /** The id in a YouTube address, or the id itself; '' when it is neither. */
  function youtubeId(text) {
    var s = String(text || '').trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    var m = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/.exec(s);
    return m ? m[1] : '';
  }
  /** A YouTube video or playlist from its address: { ytType, ytId }, { problem }, or null. */
  function youtubeRef(text) {
    var s = String(text || '').trim();
    var video = youtubeId(s);
    if (video) return { ytType: 'video', ytId: video };
    var m = /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?youtube\.com\/(?:playlist|watch|embed\/videoseries)\?(?:[^#\s]*&)?list=([A-Za-z0-9_-]+)/.exec(s);
    var id = m ? m[1] : (/^(?:PL|UU|OL)[A-Za-z0-9_-]{10,62}$/.test(s) ? s : '');
    if (!id) return null;
    // a mix, watch later or liked list is made for one viewer: no screen can play it
    if (/^(?:RD|WL|LL)/.test(id)) return { problem: 'mix' };
    return /^[A-Za-z0-9_-]{12,64}$/.test(id) ? { ytType: 'playlist', ytId: id } : null;
  }
  /** An item's own time on screen in seconds, as the gate screens read it; 0 for the usual.
   *  'indefinite' (the old menu's "stay until the next flight") is the usual too: the
   *  gate screens never held an ad longer for it, and a saved ad still carries it. */
  function adSeconds(i) {
    var d = plainObject(i && i.playback).duration, n = NaN;
    if (typeof d === 'number') n = d;
    else if (typeof d === 'string') { var t = d.trim().toLowerCase(); n = /^\d+(\.\d+)?s?$/.test(t) ? parseFloat(t) : NaN; }
    return n > 0 ? Math.round(Math.max(AD_SECONDS.least, Math.min(AD_SECONDS.most, n))) : 0;
  }
  function adLoops(i) { return plainObject(i && i.playback).loop !== false; }
  /** The airports an ad is kept to (playback.to), as the gate screens read them
   *  (fidsAdForFlight, fids-core.js): none means every flight of the airline. */
  function adCities(i) {
    var to = plainObject(i && i.playback).to, out = [];
    (Array.isArray(to) ? to : []).forEach(function (c) { c = typeof c === 'string' ? c.trim().toUpperCase() : ''; if (/^[A-Z]{3}$/.test(c) && out.indexOf(c) === -1) out.push(c); });
    return out;
  }
  function fileSize(bytes) {
    var n = Number(bytes) || 0;
    if (!n) return '';
    if (n < 1024 * 1024) return say('{n} KB', { n: Math.max(1, Math.round(n / 1024)) });
    n = (n / 1048576).toFixed(n < 10485760 ? 1 : 0);
    return say('{n} MB', { n: pageLang === 'fr' ? n.replace('.', ',') : n });
  }
  /** Why a file cannot be used for this kind (fileTypes) in our words, or ''.
   *  The server looks at the file itself too, and says why it refuses one. */
  function fileProblem(file, kind) {
    if (!file) return 'Choose a file first.';
    var logo = /logo$/.test(kind), video = VIDEO_TYPES.indexOf(file.type) !== -1;
    if (video && kind !== 'ads') return logo ? 'A logo must be a picture.' : 'A background must be a picture.';
    if (file.type === SVG_TYPE && !logo) return 'An SVG picture can only be a logo.';
    if (fileTypes(kind).indexOf(file.type) === -1) {
      return logo ? 'A logo must be a PNG, JPEG, WebP, GIF or SVG picture.' : kind === 'ads' ? 'Use a PNG, JPEG, WebP or GIF picture, or an MP4 or WebM video.' : 'A background must be a PNG, JPEG, WebP or GIF picture.';
    }
    var most = kind === 'logo' ? LIMITS.logo : video ? LIMITS.video : file.type === SVG_TYPE ? LIMITS.svg : LIMITS.image;
    if (file.size > most * 1048576) return later('That file is {size}. The most is {most} MB.', { size: function () { return fileSize(file.size); }, most: most });
    if (!file.size) return 'That file is empty.';
    return '';
  }

  // ── THE SIGN-IN ───────────────────────────────────────────────────────────
  /** When a sign-in ends, in milliseconds; the server writes it in the pass. */
  function passEnds(token) {
    try {
      var body = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      while (body.length % 4) body += '=';
      var exp = Number(JSON.parse(root.atob(body)).exp);
      return exp > 0 ? exp * 1000 : 0;
    } catch (e) { return 0; }
  }
  function readSession() {
    try {
      var s = JSON.parse(root.localStorage.getItem(SESSION_KEY) || 'null');
      if (!s || typeof s.token !== 'string' || !s.user || !(s.ends > Date.now())) return null;
      return { token: s.token, ends: s.ends, user: { name: String(s.user.name || ''), shown: String(s.user.shown || ''), role: String(s.user.role || ''), airports: codesOf(s.user.airports) } };
    } catch (e) { return null; }
  }
  function keepSession(s) {
    try {
      if (s) root.localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else root.localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* private browsing: the sign-in lasts until the tab closes */ }
  }
  function isAdmin() { return !!(state.session && state.session.user.role === 'admin'); }
  function roleLabel(role) { return say(labelOf(ROLES, role) || 'User'); }
  // ── WHO MAY CHANGE WHAT ───────────────────────────────────────────────────
  // An Admin changes everything. A Manager changes the look and the screens of
  // the airports in their account, and nothing else. A User looks. The server
  // decides every change (canChangeAirport in workers/fids-proxy.js): this
  // only leaves out the controls it would refuse.
  /** Airport codes as the server keeps them: a list, upper case, each once. */
  function codesOf(v) {
    var out = [];
    (Array.isArray(v) ? v : []).forEach(function (c) { c = String(c || '').toUpperCase(); if (/^[A-Z0-9]{3,4}$/.test(c) && out.indexOf(c) === -1) out.push(c); });
    return out;
  }
  function isManager() { return !!(state.session && state.session.user.role === 'operator'); }
  function myAirports() { return state.session ? codesOf(state.session.user.airports) : []; }
  /** May the person signed in change the look and the screens of this airport? */
  function canChange(code) { return isAdmin() || (isManager() && myAirports().indexOf(code) !== -1); }
  /** ... of the airport chosen at the top of the page. */
  function canHere() { return canChange(state.airport); }
  /** May they see and change screens at all: an Admin, or a Manager with an airport. */
  function screensAllowed() { return isAdmin() || (isManager() && myAirports().length > 0); }

  // ── STATE ─────────────────────────────────────────────────────────────────
  // v24280 — the Colours card: the way that is open ('' is the list of them,
  // undefined the one that is stored), and what was picked in each so far
  function freshRows() { return { way: undefined, option: {}, pick: {}, own: null }; }
  function fresh() {
    return {
      session: null, airport: HOME_AIRPORT, section: 'look',
      config: {}, drafts: {}, lines: {},
      screens: {}, dock: {}, library: {}, ads: {}, people: {}, fonts: {}, logos: {},
      rows: freshRows(), logoRead: null,
      allSets: false, filter: { kind: 'ads', words: '', shown: 24 }, airline: '', adModes: {}, adOpen: {}, overrides: {},
      designs: {}, pins: {},
      resend: null, fontRetry: null
    };
  }
  var state = fresh();

  // ── TALKING TO THE SERVER ─────────────────────────────────────────────────
  function Trouble(status, reason) { this.status = status; this.reason = reason || ''; }

  function ask(method, path, body, type) {
    var headers = {}, used = state.session ? state.session.token : '';
    if (used) headers.Authorization = 'Bearer ' + used;
    if (body !== undefined) headers['Content-Type'] = type || 'application/json';
    var options = { method: method, headers: headers, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' };
    if (body !== undefined) options.body = type ? body : JSON.stringify(body);
    return root.fetch(API + path, options).then(function (res) {
      return res.json().then(null, function () { return null; }).then(function (data) {
        // The server ends a sign-in at once (a new password, a removed
        // account), so a 401 to anything means this person is signed out.
        if (res.status === 401 && used && state.session && state.session.token === used) signedOut(null);
        return { status: res.status, data: data };
      });
    }, function () { return { status: 0, data: null }; });
  }
  function read(path) {
    return ask('GET', path).then(function (a) {
      if (outcome(a.status) !== 'ok' || !a.data || typeof a.data !== 'object') throw new Trouble(outcome(a.status) === 'ok' ? 500 : a.status, a.data && a.data.error);
      return a.data;
    });
  }
  /** An airport's settings; an airport nobody has set up yet has none. */
  function readAirport(code) {
    return ask('GET', '/api/airport-config/' + code).then(function (a) {
      if (a.status === 404) return {};
      if (outcome(a.status) !== 'ok' || !a.data || typeof a.data !== 'object') throw new Trouble(outcome(a.status) === 'ok' ? 500 : a.status);
      return a.data;
    });
  }

  // One change at a time to the same record, more than a second apart.
  var queues = {}, lastWrite = {};
  function inTurn(record, job) {
    var run = function () {
      var since = Date.now() - (lastWrite[record] || 0);
      var gap = since < tuning.writeGapMs ? tuning.writeGapMs - since : 0;
      return pause(gap).then(job).then(function (r) { lastWrite[record] = Date.now(); return r; },
        function (e) { lastWrite[record] = Date.now(); throw e; });
    };
    var next = (queues[record] || Promise.resolve()).then(run, run);
    queues[record] = next.then(null, function () {});
    return next;
  }
  function pause(ms) { return ms > 0 ? new Promise(function (r) { root.setTimeout(r, ms); }) : Promise.resolve(); }

  /**
   * THE ONE WAY ANYTHING IS SAVED.
   *   line    where the result is printed
   *   (where, when, words, busy, what, why() and told() are our words: a
   *   sentence, or later() when there is a value in it)
   *   record  what it is stored in (changes to one record wait their turn)
   *   where   "the departures and arrivals boards at Moncton (YQM)"
   *   when    when it shows, if not the usual two minutes
   *   send()  the request: { method, path, body } or { method, path, raw, type };
   *           it may read first, when the server replaces a whole list
   *   kept(answer)  true when the server kept what was sent
   *   done(answer)  puts the server's copy on the page
   *   words   the printed line, when "Saved for ..." does not fit
   *   after() what closes or empties once it is saved, however late that is
   *   why(answer)  the line for a refusal, when the usual one says too little
   *   told(answer) [kind, line] for an answer that did only part of it
   *   what    a few words naming it, for the section's line when the panel
   *           it was started in has closed
   *   keep    false: never kept to send again after a sign-in (a password)
   * Answers true when the change was confirmed.
   */
  function save(change) {
    if (!state.session) { signedOut(change); return Promise.resolve(false); }
    if (!(change.airport ? canChange(change.airport) : isAdmin())) { report(change, 'bad', notSavedLine(403, '', change.airport)); return Promise.resolve(false); }
    if (state.session.ends <= Date.now()) { signedOut(change); return Promise.resolve(false); }
    report(change, 'busy', change.busy || 'Saving...');
    sending++;
    var over = function (ok) { sending--; return ok; };
    return inTurn(change.record, function () { return attempt(change, true); }).then(over, function (e) { over(); throw e; });
  }
  // how many changes are on their way: leaving the page now could lose them
  var sending = 0;
  function attempt(change, mayRepeat) {
    // Nothing goes without a sign-in: a change that waited its turn while the
    // person was signed out waits for the sign-in instead.
    if (!state.session) { signedOut(change); return Promise.resolve(false); }
    var request;
    return Promise.resolve().then(change.send).then(function (r) {
      request = r;
      return r.raw !== undefined ? ask(r.method, r.path, r.raw, r.type) : ask(r.method, r.path, r.body);
    }, function (e) {
      return { status: e instanceof Trouble ? e.status : 0, data: { error: e instanceof Trouble ? e.reason : '' } };
    }).then(function (answer) {
      var kind = outcome(answer.status);
      if (kind === 'signed-out') { signedOut(change); return false; }
      // The store refuses a second write within a second, and that refusal
      // reads like a dead line. Sending the same value twice changes nothing,
      // so a PUT or PATCH is tried once more. An upload never is.
      if ((kind === 'network' || kind === 'server') && mayRepeat && request && /^(PUT|PATCH)$/.test(request.method)) {
        return pause(tuning.againMs).then(function () { return attempt(change, false); });
      }
      if (kind !== 'ok') { report(change, 'bad', (change.why && change.why(answer)) || notSavedLine(answer.status, answer.data && answer.data.error, change.airport)); return false; }
      return Promise.resolve(change.kept(answer.data || {})).then(function (kept) {
        if (!kept) { report(change, 'bad', notSavedLine(200)); return false; }
        if (change.done) change.done(answer.data || {});
        var part = change.told ? change.told(answer.data || {}) : null;
        report(change, part ? part[0] : 'ok', part ? part[1] : change.words || function () { return savedLine(ours(change.where), ours(change.when)); }, !!part);
        if (change.after) change.after();
        draw();
        return true;
      }, function (e) {
        var s = e instanceof Trouble ? e.status : 0;
        if (outcome(s) === 'signed-out') { signedOut(change); return false; }
        report(change, 'bad', 'The server took the change, but this page could not read it back. Reload the page to check.', true);
        return false;
      });
    });
  }

  /** The change to one or more fields of an airport's settings, and only those. */
  function airportChange(line, code, fields, where, extra) {
    var change = {
      line: line, record: 'airport:' + code, airport: code, where: where,
      send: function () { return { method: 'PUT', path: '/api/airport-config/' + code, body: fields }; },
      kept: function (a) {
        var cfg = plainObject(a.config);
        return Object.keys(fields).every(function (k) {
          return fields[k] === null ? cfg[k] === null || cfg[k] === undefined : sameThing(cfg[k], fields[k]);
        });
      },
      done: function (a) { takeConfig(code, a.config); }
    };
    Object.keys(extra || {}).forEach(function (k) { change[k] = extra[k]; });
    return change;
  }
  function takeConfig(code, cfg) {
    state.config[code] = fresher(plainObject(cfg));
    // which airport has which logo is read again on the way to Media
    state.logos = {};
  }

  // ── LOADING ───────────────────────────────────────────────────────────────
  // Each thing read is { ready, data } or { failed: status } or { loading }.
  function load(box, key, reader, again) {
    var now = box[key];
    if (now && !again && (now.loading || now.ready)) return;
    var asked = box[key] = { loading: true, ready: !!(now && now.ready), data: now && now.data };
    // A change saved while this was being read put a newer copy here: keep it.
    reader().then(function (data) {
      if (box[key] !== asked) return;
      box[key] = fresher(data);
      draw();
    }, function (e) {
      if (box[key] !== asked) return;
      var status = e instanceof Trouble ? e.status : 0;
      box[key] = asked.ready ? fresher(asked.data) : { failed: true, status: status };
      if (outcome(status) === 'signed-out') { box[key] = null; signedOut(null); return; }
      draw();
    });
  }
  function fresher(data) { return { ready: true, data: data, at: Date.now() }; }
  function loadConfig(again) { var c = state.airport; load(state.config, c, function () { return readAirport(c).then(function (d) { delete state.pins[c]; return d; }); }, again); }
  // A board of the airport can be a Studio design (boardDesigns) with a font of
  // its own, drawn over the font chosen here. state.pins: is there one now?
  // After a change here, the answer of the server says it (takePins).
  function loadPins(code) {
    var on = plainObject(stored().boardDesigns);
    load(state.pins, code, function () {
      return Promise.all(Object.keys(on).map(function (k) { return ask('GET', '/api/studio/live/' + code + '/' + encodeURIComponent(on[k])); })).then(function (all) {
        return all.some(function (a) { return !!plainObject(plainObject(plainObject(a.data).document).changes).font; });
      });
    });
  }
  function takePins(code, designs) {
    var d = plainObject(designs);
    state.pins[code] = fresher([].concat(d.restored || [], d.failed || []).length > 0);
  }
  function loadDock(again) {
    load(state, 'dock', function () {
      return read('/api/dry-dock').then(function (d) { if (!Array.isArray(d.docked)) throw new Trouble(500); return d; });
    }, again);
  }
  function loadScreens(again) {
    if (!screensAllowed()) return;
    load(state, 'screens', function () { return read('/api/screens').then(function (d) { return plainObject(d.screens); }); }, again);
  }
  // v24237 — the Studio designs of an airport, for the Design choice of its TVs
  function loadDesigns(code, again) {
    load(state.designs, code, function () { return read('/api/studio/designs/' + code).then(function (d) { return plainObject(d.docs); }); }, again);
  }
  function loadMedia(again) {
    load(state, 'library', function () { return read('/api/media-library').then(function (d) { return Array.isArray(d.items) ? d.items.filter(function (i) { return i && i.id; }) : []; }); }, again);
    load(state, 'ads', function () { return read('/api/media-assignments').then(adsOf); }, again);
    // v24247 — the logo each airport has (logoId, logoUrl in the list), to
    // name the airports a library picture is the logo of
    load(state, 'logos', function () { return read('/api/airport-config').then(function (d) { return Array.isArray(d.airports) ? d.airports.filter(function (a) { return a && typeof a === 'object'; }) : []; }); }, again);
  }
  function loadPeople(again) {
    if (!isAdmin()) return;
    load(state, 'people', function () { return read('/auth/users').then(function (d) { return Array.isArray(d.users) ? d.users : []; }); }, again);
  }
  function loadFonts(again) {
    if (!isAdmin()) return;
    load(state, 'fonts', function () { return read('/api/bulk-font'); }, again);
  }
  function loadSection(again) {
    if (state.section === 'look') loadConfig(again);
    if (state.section === 'airport') { loadConfig(again); loadDock(again); loadMedia(false); }
    if (state.section === 'screens') { loadScreens(again); loadDock(again); }
    if (state.section === 'media') { loadMedia(again); loadConfig(again); }
    if (state.section === 'people') loadPeople(again);
  }

  // ── MAKING THE PAGE ───────────────────────────────────────────────────────
  var doc = root.document;
  var SVG = 'http://www.w3.org/2000/svg';

  /** el('p', { class: 'x', on: { click: f } }, 'words', node, [nodes]) */
  function el(tag, props) {
    var node = doc.createElement(tag), p = props || {};
    Object.keys(p).forEach(function (k) {
      var v = p[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'on') Object.keys(v).forEach(function (type) { node.addEventListener(type, v[type]); });
      else if (k === 'colours') Object.keys(v).forEach(function (name) { if (v[name]) node.style.setProperty(name, v[name]); });
      else if (k === 'class') node.className = v;
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden') node[k] = v;
      else if (k === 'html' || k === 'style' || /^on/.test(k)) throw new Error('not here: ' + k);
      else node.setAttribute(k, v === true ? '' : String(v));
    });
    add(node, Array.prototype.slice.call(arguments, 2));
    return node;
  }
  function add(node, kids) {
    kids.forEach(function (k) {
      if (k === undefined || k === null || k === false || k === '') return;
      if (Array.isArray(k)) add(node, k);
      else if (typeof k === 'object') node.appendChild(k);
      else node.appendChild(doc.createTextNode(String(k)));
    });
  }
  function fill(node, kids) { while (node.firstChild) node.removeChild(node.firstChild); add(node, [].concat(kids)); }
  function byId(id) { return doc.getElementById(id); }

  var ICONS = {
    screens: ['M3 5h18v11H3z', 'M8 20h8', 'M12 16v4'],
    look: ['M12 3a9 9 0 1 0 0 18c1.6 0 2-1 1.4-2.1-.7-1.3.2-2.4 1.6-2.4H17a4 4 0 0 0 4-4C21 7 17 3 12 3z', 'M7.5 12h.01', 'M9.5 7.8h.01', 'M14.5 7.8h.01'],
    airport: ['M4 21V9l8-5 8 5v12', 'M9 21v-6h6v6', 'M3 21h18'],
    media: ['M3 5h18v14H3z', 'M3 16l5-5 4 4 3-3 6 6', 'M15.5 9.5h.01'],
    design: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
    people: ['M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M2.5 20c.6-4 3-6 6.5-6s5.900 2 6.500 6', 'M16 4.500a3.500 3.500 0 0 1 0 6.200', 'M18 14.500c2 .8 3.200 2.600 3.500 5.500'],
    search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
    tick: ['M5 12.500l4.500 4.500L19 7.500'],
    warn: ['M12 8v5', 'M12 16.500h.01', 'M12 3l9.500 17h-19z'],
    close: ['M6 6l12 12', 'M18 6L6 18'],
    down: ['M6 9l6 6 6-6'],
    play: ['M8 5l11 7-11 7z'],
    brand: ['M4 8h9M19 8h1', 'M4 16h1M11 16h9', 'M16 5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z', 'M8 13.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z'],
    sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400']
  };
  function icon(name) {
    var svg = doc.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    ICONS[name].forEach(function (d) {
      var path = doc.createElementNS(SVG, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
    return svg;
  }

  /** `label`: our words, a sentence or later(). */
  function button(label, props, extraClass) {
    var p = props || {};
    p.type = p.type || 'button';
    p.class = 'btn' + (extraClass ? ' ' + extraClass : '');
    return el('button', p, ours(label));
  }

  /** The line under a control. Drawn empty, so the first words have a place. */
  function line(key) {
    var now = state.lines[key];
    var node = el('p', { class: 'line', id: 'line-' + key });
    paintLine(node, now);
    return node;
  }
  function paintLine(node, now) {
    node.className = 'line' + (now ? ' ' + now.kind : '');
    if (!now) { fill(node, []); return; }
    var mark = now.kind === 'ok' ? icon('tick') : now.kind === 'bad' ? icon('warn') : null;
    fill(node, [mark ? el('span', { class: 'mark' }, mark) : null, el('span', {}, ours(now.words))]);
  }
  // A panel's line, and the line of the section it was opened from.
  // (v24285: the stock search, the airline a logo stands for, and the role of a person too)
  var HOMES = { screen: 'screens', item: 'library', override: 'library', file: 'library', youtube: 'library', stock: 'library', 'ads-add': 'ads', 'drop-set': 'colours', many: 'font', person: 'people', password: 'people', role: 'people' };
  /** The result of a save, under its control; when that is in a panel that
   *  has closed since (Esc, Back, Cancel), on the section's own line too,
   *  after the name of the change. `whole`: the line says all of it already
   *  (it does not start with Not saved or Not sent). */
  function report(change, kind, words, whole) {
    note(change.line, kind, words);
    var home = HOMES[change.line];
    if (!home || kind === 'busy' || byId('line-' + change.line)) return;
    note(home, kind, kind !== 'bad' || whole || !change.what ? words :
      later('{what}: {line}', { what: function () { return ours(change.what); }, line: function () { return smallFirst(ours(words)); } }));
  }
  /** Writes a line, in our words, and reads it out. */
  function note(key, kind, words) {
    if (!key) return;
    state.lines[key] = words ? { kind: kind, words: words } : null;
    var node = byId('line-' + key);
    if (node) paintLine(node, state.lines[key]);
    var a = byId('announcer');
    if (a && words) a.textContent = ours(words);
  }

  /** One of a few, as a row of big buttons. The label and the options are our words. */
  function choice(o) {
    return el('div', { class: 'segments' + (o.stack ? ' stack' : ''), role: 'radiogroup', 'aria-label': ours(o.label) },
      o.options.map(function (opt, i) {
        var id = o.id + '-' + i, on = opt.value === o.value;
        return el('label', { class: 'segment' + (on ? ' on' : '') + (o.disabled ? ' off' : ''), for: id },
          el('input', { type: 'radio', id: id, name: o.id, checked: on, disabled: !!o.disabled, on: { change: function () { o.pick(opt.value); } } }),
          on ? icon('tick') : null, el('span', {}, ours(opt.label)));
      }));
  }

  /** `title`, `boards`: our words. */
  function card(title, boards, kids, id) {
    return el('section', { class: 'card', id: id, 'aria-label': ours(title) },
      el('h2', {}, ours(title)),
      boards ? el('p', { class: 'boards' }, say('Changes: {boards}.', { boards: ours(boards) })) : null,
      kids);
  }

  // ── WHAT IS OPEN ON TOP ───────────────────────────────────────────────────
  // Panels, questions and lists that drop down all go through here, so that one
  // press of Esc, or of the phone's Back button, closes every one of them.
  //
  // While anything is open there is ONE extra step in the browser's history, for
  // Back to use up. Going back is not instant, so the step is added and taken
  // away by keepStep(), which waits for the browser before it does the next one.
  var layers = [], step = false, stepping = 0;

  function keepStep() {
    if (stepping) return;
    if (layers.length && !step) {
      try { root.history.pushState({ open: true }, ''); step = true; } catch (e) {}
    } else if (!layers.length && step) {
      step = false;
      stepping = root.setTimeout(stepped, 800);     // if the browser never answers
      try { root.history.back(); } catch (e) { stepped(); }
    }
  }
  function stepped() { root.clearTimeout(stepping); stepping = 0; showSection(); keepStep(); }
  function wentBack() {
    if (stepping) { stepped(); return; }
    step = false;
    closeAll();
    showSection();
  }
  /** The section in the address, so a reload or a bookmark opens it again. */
  function showSection() {
    try { if (root.location.hash !== '#' + state.section) root.history.replaceState(root.history.state, '', '#' + state.section); } catch (e) {}
  }

  function openLayer(layer) {
    layers.push(layer);
    settleLayers();
    keepStep();
    return layer;
  }
  function closeLayer(layer) {
    var at = layers.indexOf(layer);
    if (at === -1) return;
    layers.splice(at).reverse().forEach(dropLayer);
    settleLayers();
    focusAgain(layer.from);
    root.setTimeout(keepStep, 0);
  }
  // v24285 — Cancel, the X, Esc and a click beside a window: every window
  // with picks or words not saved (typed) asks before they are thrown away.
  // On that question, Esc and a click beside it are Stay here. A save closes
  // the window itself (close), with nothing to ask.
  function losing(layer) { return !!(layer.typed && layer.typed()); }
  function dismiss(layer) {
    if (!losing(layer)) { closeLayer(layer); return; }
    question({ title: 'Close without saving?', plain: true, body: 'You picked or typed something and did not save it. It is lost if you close this window now.', no: 'Stay here', yes: 'Close without saving', run: function () {} });
    layers[layers.length - 1].staying = true;
  }
  function dismissAll() {
    if (!layers.length) return false;
    var top = layers[layers.length - 1], open = layers.filter(losing)[0];
    if (top.staying) closeLayer(top);
    else if (open) dismiss(open);
    else closeAll();
    return true;
  }
  function closeAll() {
    if (!layers.length) return false;
    var first = layers[0];
    layers.splice(0).reverse().forEach(dropLayer);
    settleLayers();
    focusAgain(first.from);
    root.setTimeout(keepStep, 0);
    return true;
  }
  function dropLayer(layer) {
    if (layer.node && layer.node.parentNode) layer.node.parentNode.removeChild(layer.node);
    if (layer.closed) layer.closed();
  }
  function settleLayers() {
    var modal = layers.filter(function (l) { return l.modal; });
    var app = byId('app');
    if (app) { if (modal.length) app.setAttribute('inert', ''); else app.removeAttribute('inert'); }
    modal.forEach(function (l, i) { if (i < modal.length - 1) l.node.setAttribute('inert', ''); else l.node.removeAttribute('inert'); });
    if (doc.body) doc.body.classList.toggle('still', modal.length > 0);
  }
  function focusAgain(id) {
    var node = id && byId(id);
    if (node && node.focus) node.focus();
  }
  /** Draws again without losing the place: the same field, the same caret. */
  function keepPlace(paint) {
    var was = doc.activeElement, id = was && was.id, from = null, to = null;
    try { from = was.selectionStart; to = was.selectionEnd; } catch (e) {}
    paint();
    var node = id && byId(id);
    if (!node || doc.activeElement === node) return;
    node.focus();
    try { if (typeof from === 'number') node.setSelectionRange(from, to); } catch (e) {}
  }
  /** A field that filters as you type. An accent being composed is left alone. */
  function searchField(props, typed) {
    var field, tell = function (e) { if (!e.isComposing) typed(field.value); };
    props.type = 'search'; props.class = 'field'; props.autocomplete = 'off'; props.spellcheck = 'false';
    props.on = { input: tell, compositionend: function () { typed(field.value); } };
    field = el('input', props);
    return field;
  }

  /** A panel in the middle of the page. draw(panel) gives its contents; the title is our words. */
  function openPanel(o) {
    var from = doc.activeElement && doc.activeElement.id;
    var body = el('div', { class: 'panel-body' });
    var layer = { modal: true, from: from };
    var titleId = 'panel-title-' + (layers.length + 1);
    var title = el('h2', { id: titleId });
    var close = el('button', { type: 'button', class: 'x', on: { click: function () { dismiss(layer); } } }, icon('close'));
    var box = el('div', { class: 'panel' + (o.wide ? ' wide' : '') + (o.small ? ' small' : ''), role: o.small ? 'alertdialog' : 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
      el('div', { class: 'panel-head' }, title, close), body);
    layer.node = el('div', { class: 'shade', on: { pointerdown: function (e) { if (e.target === layer.node) dismissAll(); } } }, box);
    layer.closed = o.closed;
    // something filled in and not saved: leaving the page asks first (unsaved),
    // and closing the window too (v24285)
    layer.typed = o.typed;
    layer.draw = function () {
      fill(title, ours(o.title)); close.setAttribute('aria-label', say('Close'));
      keepPlace(function () { fill(body, o.draw(layer)); });
    };
    layer.close = function () { closeLayer(layer); };
    layer.dismiss = function () { dismiss(layer); };
    byId('layers').appendChild(layer.node);
    openLayer(layer);
    layer.draw();
    var first = o.focus && byId(o.focus);
    (first || close).focus();
    return layer;
  }

  /** Asks before something that takes things away: title, body, yes and no are our words. */
  function question(o) {
    openPanel({
      title: o.title, small: true, focus: 'answer-no',
      draw: function (panel) {
        return [
          [].concat(o.body).map(function (t) { return el('p', {}, ours(t)); }),
          el('div', { class: 'actions' },
            button(o.no || (o.yes ? 'Cancel' : 'Close'), { id: 'answer-no', on: { click: function () { panel.close(); } } }),
            // with no yes, it only tells why not (v24247)
            o.yes ? button(o.yes, { id: 'answer-yes', on: { click: function () { if (o.keepOthers) panel.close(); else closeAll(); o.run(); } } }, o.plain ? 'primary' : 'danger') : null)
        ];
      }
    });
  }

  /** Type a name or a code, pick from the list. Used for airports and airlines.
   *  label, hint and none are our words; the names in options are written as they are,
   *  and a third word in one is another name that finds it. */
  function finder(o) {
    var typed = '', at = 0, layer = null;
    var list = el('ul', { class: 'found', id: o.id + '-list', role: 'listbox', 'aria-label': ours(o.label), hidden: true });
    var input = el('input', {
      type: 'text', id: o.id, class: 'field', autocomplete: 'off', spellcheck: 'false', role: 'combobox',
      'aria-expanded': 'false', 'aria-controls': o.id + '-list', 'aria-label': ours(o.label), placeholder: ours(o.hint), disabled: !!o.disabled,
      value: o.shown || '',
      on: {
        focus: function () { input.select && input.select(); },
        click: open,
        input: function () { typed = input.value; at = 0; open(); paint(); },
        keydown: function (e) {
          var found = matches();
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!layer) { open(); return; }
            at = Math.max(0, Math.min(found.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
            paint();
          } else if (e.key === 'Enter' && layer) {
            e.preventDefault();
            if (found[at]) take(found[at]);
          } else if (e.key === 'Tab' && layer) { closeLayer(layer); }
        }
      }
    });
    function matches() {
      var words = fold(typed);
      if (!words) return o.options;
      var exact = [], starts = [], within = [];
      o.options.forEach(function (op) {
        var name = fold(op[1]), also = fold(op[2]), code = fold(op[0]);
        if (code === words) exact.push(op);
        else if (name.indexOf(words) === 0 || also.indexOf(words) === 0 || code.indexOf(words) === 0) starts.push(op);
        else if (name.indexOf(words) !== -1 || also.indexOf(words) !== -1 || (name + ' (' + code + ')').indexOf(words) !== -1) within.push(op);
      });
      var out = exact.concat(starts, within);
      if (o.free && !exact.length && o.free.test(typed.trim().toUpperCase())) out.push([typed.trim().toUpperCase(), '']);
      return out;
    }
    function paint() {
      var found = matches();
      fill(list, found.length ? found.map(function (op, i) {
        return el('li', {
          role: 'option', id: o.id + '-o' + i, class: i === at ? 'at' : '', 'aria-selected': i === at ? 'true' : 'false',
          on: { pointerdown: function (e) { e.preventDefault(); }, click: function () { take(op); } }
        }, el('span', {}, op[1] || say('Use this code')), el('span', { class: 'code' }, op[0]));
      }) : el('li', { class: 'none' }, ours(o.none)));
      input.setAttribute('aria-activedescendant', found.length ? o.id + '-o' + at : '');
      var here = byId(o.id + '-o' + at);
      if (here && here.scrollIntoView) here.scrollIntoView({ block: 'nearest' });
    }
    function open() {
      if (layer || o.disabled) return;
      layer = { modal: false, within: wrap, closed: function () {
        layer = null; typed = ''; at = 0; list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.value = o.shown || '';
      } };
      list.hidden = false; input.setAttribute('aria-expanded', 'true');
      openLayer(layer);
      paint();
    }
    function take(op) { if (layer) closeLayer(layer); o.pick(op[0]); }
    var wrap = el('div', { class: 'finder' + (o.class ? ' ' + o.class : '') }, icon('search'), input, list);
    return wrap;
  }
  function fold(s) {
    s = String(s || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) {}
    return s.replace(/[’']/g, '').trim();
  }

  // ── THE FRAME ─────────────────────────────────────────────────────────────
  var SECTIONS = [
    { id: 'screens', label: 'Screens', sub: 'Every TV and what it shows', view: screensView },
    { id: 'look', label: 'Look', sub: 'Colours, font, row size', view: lookView },
    { id: 'airport', label: 'Airport', sub: 'Name, logo, dry dock', view: airportView },
    { id: 'media', label: 'Media', sub: 'Library and gate screen ads', view: mediaView },
    { id: 'design', label: 'Design', sub: 'Display Studio', view: designView },
    { id: 'people', label: 'People', sub: 'Who can sign in', view: peopleView }
  ];
  function sectionOf(id) {
    for (var i = 0; i < SECTIONS.length; i++) if (SECTIONS[i].id === id) return SECTIONS[i];
    return null;
  }
  /** v24285 — a section is in the side column only for who can open it:
   *  People for an Admin, Screens for an Admin or a Manager with an airport. */
  function sectionShown(s) {
    if (s.id === 'people') return isAdmin();
    if (s.id === 'screens') return screensAllowed();
    return true;
  }

  function buildApp() {
    var who = state.session.user;
    fill(byId('app'), [
      el('header', { class: 'top' },
        backButton('back-to-board', 'on-navy'),
        el('div', { class: 'brand' }, el('span', { class: 'brand-mark' }, icon('brand')), el('span', { class: 'brand-word' }, say('Settings'))),
        finder({
          id: 'airport', class: 'airport', label: 'Airport', hint: 'Type a name or code', shown: place(state.airport),
          options: airportChoices(), none: 'No airport of ours by that name or code.', pick: changeAirport
        }),
        el('div', { class: 'top-right' },
          languageSwitch(),
          el('span', { class: 'who' }, el('span', { class: 'who-words' }, say('Signed in as'), ' '), el('b', {}, who.shown || who.name), ' (' + roleLabel(who.role) + ')'),
          button('Sign out', { id: 'sign-out', on: { click: signOut } }, 'on-navy'))),
      el('div', { class: 'under' },
        el('nav', { id: 'nav', class: 'nav', 'aria-label': say('Sections') }),
        el('main', { id: 'main', tabindex: '-1' }))
    ]);
    draw();
  }

  function drawNav() {
    var here = sectionOf(state.section);
    fill(byId('nav'), [
      el('button', { type: 'button', class: 'nav-open', id: 'nav-open', 'aria-expanded': navLayer ? 'true' : 'false', on: { click: toggleNav } },
        icon(here.id), el('span', {}, say(here.label)), el('span', { class: 'nav-hint' }, say('Sections')), icon('down')),
      el('ul', { class: navLayer ? 'open' : '' }, SECTIONS.filter(sectionShown).map(function (s) {
        var on = s.id === state.section, words = [el('span', { class: 'tile' }, icon(s.id)), el('span', { class: 'nav-words' }, el('b', {}, say(s.label)), el('span', {}, say(s.sub)))];
        // v24285 — Design is the Studio itself, in a new tab
        if (s.id === 'design') return el('li', {}, el('a', { id: 'nav-design', class: 'nav-link', href: studioAddress(state.airport), target: '_blank', rel: 'noopener noreferrer' }, words));
        return el('li', {}, el('button', {
          type: 'button', id: 'nav-' + s.id, class: on ? 'on' : '', 'aria-current': on ? 'page' : null,
          on: { click: function () { goTo(s.id); } }
        }, words));
      }).concat(el('li', { class: 'nav-old' },
        el('p', {}, el('a', { id: 'gate-desk', href: gateDeskAddress(state.airport), target: '_blank', rel: 'noopener noreferrer', title: say('A gate screen of {airport}, in a new tab. You sign in again there.', { airport: place(state.airport) }) }, say('Gate corrections and test flights'))))))
    ]);
  }

  // ── ENGLISH OR FRENCH ─────────────────────────────────────────────────────
  /** The two languages, each by its own name: in the bar, and on the sign-in box. */
  function languageSwitch() {
    return el('div', { class: 'tongues', role: 'group', 'aria-label': say('Language of this page') }, LANGUAGES.map(function (l) {
      return el('button', { type: 'button', id: 'speak-' + l.value, lang: l.value, 'aria-pressed': l.value === pageLang ? 'true' : 'false', on: { click: function () { speak(l.value); } } }, l.name);
    }));
  }
  function markLanguage() { if (doc.documentElement) doc.documentElement.setAttribute('lang', pageLang); }
  /** The page in the other language, at once. The section, the airport and
   *  what is picked or typed stay, so nothing is asked first: the picks are in
   *  the state, a panel keeps its own and is drawn again (draw), and a field
   *  typed in and not taken yet gets its text back. */
  function speak(to) {
    if (to === pageLang) return;
    layers.filter(function (l) { return !l.modal; }).forEach(closeLayer);
    pageLang = to;
    try { root.localStorage.setItem(LANGUAGE_KEY, to); } catch (e) {}
    markLanguage();
    // what was read out stays in the language it was said in: it goes (the
    // line on the page has it in the new one)
    fill(byId('announcer'), []);
    if (state.session) {
      var typed = typedIn(byId('main'), {});
      buildApp();
      Object.keys(typed).forEach(function (id) { var f = byId(id); if (f && f.value !== typed[id]) f.value = typed[id]; });
    } else if (paintSignIn) paintSignIn();
    focusAgain('speak-' + to);
  }
  /** The text in each field under a node, by the id of the field. */
  function typedIn(node, out) {
    Array.prototype.forEach.call((node && node.childNodes) || [], function (n) {
      if (n.id && inField(n) && String(n.tagName).toUpperCase() === 'INPUT') out[n.id] = n.value;
      typedIn(n, out);
    });
    return out;
  }

  var navLayer = null;
  function toggleNav() {
    if (navLayer) { closeLayer(navLayer); return; }
    navLayer = { modal: false, within: byId('nav'), from: 'nav-open', closed: function () { navLayer = null; drawNav(); } };
    openLayer(navLayer);
    drawNav();
  }
  function goTo(id) {
    if (!sectionOf(id) || !sectionShown(sectionOf(id))) return;
    closeAll();
    state.section = id;
    showSection();
    loadSection(false);
    draw();
    if (root.scrollTo) root.scrollTo(0, 0);
  }
  // WHAT IS NOT SAVED YET. Look picks are drafts (state.drafts). The name of
  // the airport and the name of a colour set are typed, and kept while they
  // are. A role picked on the People card waits for its Save. A panel with
  // something filled in says so itself (typed, in openPanel). Closing the
  // tab, signing out or changing airport asks first while any of it would
  // be lost (v24247).
  function lookDrafts() { return Object.keys(state.drafts).length > 0; }
  function nameTyped() {
    var n = state.nameDraft;
    return !!(n && n.code === state.airport && tidy(n.text).slice(0, 60) !== tidy(stored().displayName));
  }
  function setNameTyped() { return !!tidy(state.setName) && canHere() && openWay() === 'own'; }
  /** Picked or typed for the airport chosen at the top: lost when it changes. */
  function airportUnsaved() { return lookDrafts() || nameTyped() || setNameTyped(); }
  function unsaved() {
    return airportUnsaved() || layers.some(function (l) { return !!(l.typed && l.typed()); });
  }

  // ── BACK TO THE BOARD (v24278) ────────────────────────────────────────────
  // Esc with nothing open, the button at the top, and the one of the sign-in
  // box, all the same. Before, Esc did nothing here and no button led away.
  // A link of a board says which board it is on (?from=, and the gate): the
  // tab it opened is closed, and the board is there behind it. When the
  // browser keeps the tab open, or nobody came from a board, the tab itself
  // goes to the board of the airport picked.
  var leaving = false;
  /** Where this tab came from: { from, gate, ap }, or null. */
  function cameFrom() {
    try {
      var kept = plainObject(JSON.parse(root.sessionStorage.getItem(FROM_KEY) || 'null'));
      if (!Object.prototype.hasOwnProperty.call(BOARD_PAGES, kept.from)) return null;
      return { from: kept.from, gate: GATE.test(String(kept.gate || '')) ? String(kept.gate) : '', ap: String(kept.ap || '') };
    } catch (e) { return null; }
  }
  function boardAddress() {
    var came = cameFrom() || { from: 'fids', gate: '', ap: '' };
    return BOARDS + BOARD_PAGES[came.from] + '?ap=' + encodeURIComponent(state.airport)
      // a gate belongs to its own airport
      + (came.from === 'gids' && came.gate && came.ap === state.airport ? '&gate=' + encodeURIComponent(came.gate) : '');
  }
  function goToBoard() {
    if (leaving) return;
    leaving = true;
    closeAll();
    var to = boardAddress(), depart = function () {
      // the step of a panel just closed goes first (keepStep): it would stop the way out
      if (step || stepping) { root.setTimeout(depart, 30); return; }
      root.location.assign(to);
      // still here (the board could not be reached): the button works again
      root.setTimeout(function () { leaving = false; }, 4000);
    };
    if (!cameFrom()) { root.setTimeout(depart, 0); return; }
    try { root.close(); } catch (e) {}
    root.setTimeout(function () { if (!root.closed) depart(); }, tuning.closeMs);
  }
  function backToBoard() {
    if (leaving) return;
    if (!state.session) { backFromSignIn(); return; }
    if (!unsaved() && !sending) { goToBoard(); return; }
    question({
      title: 'Leave without saving?', plain: true,
      body: unsaved() ? 'You picked or typed something and did not save it. It is lost if you go back to the board now.' : 'A change is still being saved. It can be lost if you go back to the board now.',
      no: 'Stay here', yes: 'Leave without saving', run: goToBoard
    });
  }
  function backButton(id, look) {
    return el('button', { type: 'button', id: id, class: 'btn back' + (look ? ' ' + look : ''), 'aria-keyshortcuts': 'Escape', on: { click: backToBoard } },
      el('span', {}, '\u2190 ' + say('Back to the board')), el('kbd', { 'aria-hidden': 'true' }, 'Esc'));
  }
  /** Typing somewhere? Then Esc leaves the field, and the next one the page. */
  function inField(node) {
    if (!node || node === doc.body) return false;
    var tag = String(node.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable === true) return true;
    return tag === 'INPUT' && !/^(radio|checkbox|button|submit|reset|file|image|range|color)$/i.test(String(node.type || node.getAttribute('type') || 'text'));
  }
  function pressedEsc(e) {
    // Whatever is open, all of it, at once.
    if (state.session && dismissAll()) { e.preventDefault(); e.stopPropagation(); return; }
    // A key held down closes and no more; an accent being composed is the
    // keyboard's own.
    if (e.isComposing) return;
    e.preventDefault();
    if (e.repeat) return;
    if (inField(doc.activeElement)) { doc.activeElement.blur(); return; }
    if (byId('signin-stay')) { showSignIn(''); return; }     // its question: Esc is Stay here
    backToBoard();
  }

  function changeAirport(code) {
    if (code === state.airport || !airportName(code)) { redrawTop(); return; }
    var go = function () {
      state.airport = code; state.drafts = {}; state.lines = {}; state.allSets = false; state.nameDraft = null; state.setName = ''; state.rows = freshRows();
      try { root.localStorage.setItem(AIRPORT_KEY, code); } catch (e) {}
      buildApp();
      loadSection(false);
      draw();
    };
    if (!airportUnsaved()) { go(); return; }
    question({
      title: 'Leave without saving?', plain: true,
      body: later('You picked or typed something for {airport} and did not save it. It is lost if you change airport now.', { airport: placed(state.airport) }),
      no: 'Stay here', yes: 'Leave without saving', run: go
    });
  }
  function redrawTop() { var f = byId('airport'); if (f) f.value = place(state.airport); }

  function draw() {
    if (!state.session || !byId('main')) return;
    var here = sectionOf(state.section);
    keepPlace(function () { drawNav(); fill(byId('main'), here.view()); });
    doc.title = say('{section}, {airport} - Settings', { section: say(here.label), airport: place(state.airport) });
    // A list that had dropped down from what was just drawn over is gone.
    layers.filter(function (l) { return l.within && !doc.contains(l.within); }).forEach(closeLayer);
    layers.slice().forEach(function (l) { if (l.draw) l.draw(); });
  }

  /** `may`: what the person signed in may do here; `managers`: a Manager of
   *  the airport can too. The title and the words are our words. */
  function heading(title, words, may, managers) {
    return [
      el('h1', {}, ours(title)),
      words ? el('p', { class: 'lede' }, ours(words)) : null,
      may ? null : lookOnly(managers)
    ];
  }
  /** v24285 — the one short line that says why nothing here can be changed. */
  function lookOnly(managers) {
    return el('p', { class: 'notice' }, say(managers ? 'Look only. An Admin or a Manager of this airport can change this.' : 'Look only. An Admin can change this.'));
  }
  /** Loading, or why it could not be read, with a way to try again. `what`: our words. */
  function waiting(box, what, again) {
    if (box && box.failed) {
      return el('div', { class: 'card' }, el('p', { class: 'line bad' }, el('span', { class: 'mark' }, icon('warn')), el('span', {}, notReadLine(what, box.status))),
        outcome(box.status) === 'not-admin' ? null : el('div', { class: 'actions left' }, button('Try again', { on: { click: function () { again(true); draw(); } } })));
    }
    return el('div', { class: 'card' }, el('p', { class: 'quiet' }, say('Reading {what}...', { what: ours(what) })));
  }
  function ready(box) { return !!(box && box.ready); }

  // ── LOOK ──────────────────────────────────────────────────────────────────
  // Pick, look at the sample, press Save. A pick that is not saved yet is a
  // draft; nothing on a TV moves until Save.
  function stored() { return plainObject((state.config[state.airport] || {}).data); }
  function storedTheme(cfg) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].value === cfg.theme) return cfg.theme;
    return THEMES[0].value;
  }
  var LOOK = {
    // v24280 — a finished set of row colours, or null
    rowColours: function (cfg) { return COLOURS.kept(cfg.rowColours); },
    font: function (cfg) { return cfg.font ? String(cfg.font) : 'orion-nord'; },
    logoSize: function (cfg) { return pick(ROW_SIZES, cfg.logoSize || ''); },
    hideAirlinePrefix: function (cfg) { return cfg.hideAirlinePrefix === true; },
    airlineStyle: function (cfg) { return pick(AIRLINE_COLUMN, cfg.airlineStyle); },
    hideWeather: function (cfg) { return cfg.hideWeather === true; },
    wxIcons: function (cfg) { return pick(WEATHER_ICONS, cfg.wxIcons || ''); },
    floor: function (cfg) { return pick(FLOORS, cfg.floor || ''); },
    // '15' and anything the boards do not know are the usual, as on the boards
    videoEvery: function (cfg) { return labelOf(VIDEO_EVERY, cfg.videoEvery) ? cfg.videoEvery : ''; },
    // v24234 — the ticked messages, in the order of the list above
    tickerMessages: function (cfg) {
      var ids = Array.isArray(cfg.tickerMessages) ? cfg.tickerMessages : [];
      return TICKER_MESSAGES.map(function (m) { return m.value; }).filter(function (id) { return ids.indexOf(id) !== -1; });
    },
    // v24242 — the board languages, as the boards read them; [] is none of
    // its own (the usual ones)
    langs: function (cfg) { return langsOf(cfg.langs, state.airport); },
    // v24234 — the night look, every part of it, as the server keeps it
    dayNight: function (cfg) {
      var d = plainObject(cfg.dayNight), has = function (k) { return Object.prototype.hasOwnProperty.call(d, k); };
      return {
        enabled: d.enabled === true,
        day: has('day') ? pick(DAY_NIGHT_LOOKS, d.day) : DAY_NIGHT_START.day,
        night: has('night') ? pick(DAY_NIGHT_LOOKS, d.night) : DAY_NIGHT_START.night,
        dayStart: CLOCK.test(String(d.dayStart)) ? d.dayStart : DAY_NIGHT_START.dayStart,
        nightStart: CLOCK.test(String(d.nightStart)) ? d.nightStart : DAY_NIGHT_START.nightStart
      };
    }
  };
  function paintOf(theme) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].value === theme && THEMES[i].paint) return THEMES[i].paint;
    return THEMES[0].paint;
  }
  function now(field) { return field in state.drafts ? state.drafts[field] : LOOK[field](stored()); }
  function isDraft(fields) { return fields.some(function (f) { return f in state.drafts; }); }
  function pickLook(field, value, line) {
    if (sameThing(value, LOOK[field](stored()))) delete state.drafts[field];
    else state.drafts[field] = value;
    if (line) state.lines[line] = null;
    draw();
  }
  function dropDraft(fields) { fields.forEach(function (f) { delete state.drafts[f]; }); }

  function saveLook(line, fields, where, toSend) {
    var code = state.airport, body = toSend || {};
    if (!toSend) fields.forEach(function (f) { if (f in state.drafts) body[f] = state.drafts[f]; });
    var change = airportChange(line, code, body, boardsAt(where, code));
    var done = change.done;
    change.done = function (a) {
      done(a);
      if ('font' in body) takePins(code, a.designFonts);
      if (state.airport !== code) return;
      // A newer pick made while this one was being sent stays a draft.
      fields.forEach(function (f) { if (f in state.drafts && sameThing(state.drafts[f], LOOK[f](stored()))) delete state.drafts[f]; });
    };
    return save(change);
  }
  /** Save and Put it back, only while there is something to save. `back`: what
   *  else goes back. `again`: what is stored can be saved again (Save alone). */
  function saveBar(key, fields, press, back, again) {
    var draft = isDraft(fields);
    return el('div', { class: 'save' },
      canHere() && (draft || again) ? el('div', { class: 'actions left' },
        button('Save', { id: 'save-' + key, on: { click: press } }, 'primary'),
        draft ? button('Put it back', { id: 'back-' + key, on: { click: function () { dropDraft(fields); state.lines[key] = null; if (back) back(); draw(); } } }) : null,
        draft ? el('span', { class: 'not-yet' }, say('Not saved yet')) : null) : null,
      line(key));
  }
  /** One choice on a card: title, boards, ask, hint and where are our words. */
  function simpleCard(o) {
    return card(o.title, o.boards, [
      o.ask ? el('p', { class: 'boards' }, ours(o.ask)) : null,
      choice({ id: o.key, label: o.ask || o.title, options: o.options, value: now(o.field), disabled: !canHere(), stack: o.stack, pick: function (v) { pickLook(o.field, v, o.key); } }),
      o.hint ? el('p', { class: 'hint' }, ours(o.hint)) : null,
      saveBar(o.key, [o.field], function () { saveLook(o.key, [o.field], o.where || TABLE_BOARDS); })
    ], 'card-' + o.key);
  }

  function lookView() {
    var here = airportName(state.airport), box = state.config[state.airport];
    var top = heading(later('Look: every board at {airport}', { airport: named(state.airport) }), canHere()
      ? 'Pick, then press Save.' : later('How the boards at {airport} are set.', { airport: placed(state.airport) }), canHere(), true);
    if (!ready(box)) return [top, waiting(box, later('the look of {airport}', { airport: placed(state.airport) }), loadConfig)];
    // v24285 — said once here, and on a card only where it is not so
    return [top, el('p', { class: 'lede', id: 'look-boards' }, say('Departures and arrivals, unless a card says otherwise.')), el('div', { class: 'look' },
      el('div', { class: 'sample-side', id: 'sample-side' }, sampleCard()),
      el('div', { class: 'cards' },
        coloursCard(), nightCard(), fontCard(), langsCard(), rowsCard(),
        simpleCard({
          key: 'icons', title: 'Weather icons', boards: 'gate screens, departures and arrivals', field: 'wxIcons', options: WEATHER_ICONS, where: 'the gate, departures and arrivals boards',
          hint: 'Day and night is Colour by day, Solid at night. On departures and arrivals, only Classic looks different.'
        }),
        simpleCard({ key: 'floor', title: 'Bottom of the board', field: 'floor', options: FLOORS, hint: 'Earth, now is the planet at this minute, with today\'s flights. Classic is the earlier picture.' }),
        tickerCard()))];
  }
  // v24285 — THE ROWS: their size, the flight numbers, the airline column and
  // the weather column, on one card with one Save. Two of them change the
  // baggage boards too, and say so on their own line.
  var ROW_FIELDS = ['logoSize', 'hideAirlinePrefix', 'airlineStyle', 'hideWeather'];
  function rowsCard() {
    var part = function (key, title, field, options, hint) {
      return el('div', { class: 'ask', id: 'part-' + key }, el('span', { class: 'over' }, say(title)),
        choice({ id: key, label: title, options: options, value: now(field), disabled: !canHere(), pick: function (v) { pickLook(field, v, 'rows'); } }),
        hint ? el('p', { class: 'hint' }, say(hint)) : null);
    };
    return card('The rows', '', [
      part('size', 'Row size', 'logoSize', ROW_SIZES, 'Bigger rows read from farther away. Fewer flights fit.'),
      part('numbers', 'Flight numbers', 'hideAirlinePrefix', FLIGHT_NUMBERS, 'Baggage boards too.'),
      part('airline', 'Airline column', 'airlineStyle', AIRLINE_COLUMN, 'Baggage boards too.'),
      part('weather', 'Weather column', 'hideWeather', WEATHER_COLUMN),
      saveBar('rows', ROW_FIELDS, function () {
        var bags = ['hideAirlinePrefix', 'airlineStyle'].some(function (f) { return f in state.drafts; });
        saveLook('rows', ROW_FIELDS, bags ? 'the departures, arrivals and baggage boards' : TABLE_BOARDS);
      })
    ], 'card-rows');
  }

  // v24234 — THE NIGHT LOOK, for every departures and arrivals board of the
  // airport: off, or one look by day and one by night, each from a time of
  // the airport. The boards read the time where the airport is, whatever
  // the clock of the TV says, and switch within a minute of it.
  /** The looks to offer. "Your own colours" are the older ones of the airport
   *  (customColors), which the Colours card no longer changes: only where there are some. */
  function nightLooks(picked) {
    return DAY_NIGHT_LOOKS.filter(function (l) { return l.value !== 'custom' || picked === 'custom' || hasOlderColours(); });
  }
  function nightCard() {
    var dn = now('dayNight'), admin = canHere();
    var part = function (k, v) {
      var next = {};
      Object.keys(dn).forEach(function (key) { next[key] = key === k ? v : dn[key]; });
      pickLook('dayNight', next, 'night');
    };
    var clock = function (k, id, label) {
      return el('div', { class: 'clock' },
        el('label', { class: 'over', for: id }, label),
        el('input', {
          type: 'time', id: id, class: 'field time', value: dn[k], step: '60', disabled: !admin,
          on: { change: function (e) {
            var v = tidy(e.target.value).slice(0, 5);
            if (!CLOCK.test(v)) { note('night', 'bad', 'A time is hours and minutes, like 07:00.'); return; }
            part(k, v);
          } }
        }));
    };
    return card('Night look', '', [
      choice({ id: 'night-on', label: 'Night look', options: DAY_NIGHT_ON, value: dn.enabled, disabled: !admin, stack: true, pick: function (v) { part('enabled', v); } }),
      dn.enabled ? [
        el('h3', {}, say('By day')),
        choice({ id: 'day-look', label: 'Look by day', options: nightLooks(dn.day), value: dn.day, disabled: !admin, pick: function (v) { part('day', v); } }),
        clock('dayStart', 'day-start', say('Day starts at')),
        el('h3', {}, say('By night')),
        choice({ id: 'night-look', label: 'Look by night', options: nightLooks(dn.night), value: dn.night, disabled: !admin, pick: function (v) { part('night', v); } }),
        clock('nightStart', 'night-start', say('Night starts at')),
        el('p', { class: 'hint' }, say('Airport time.')),
        dn.day === 'custom' || dn.night === 'custom' ? el('p', { class: 'hint' }, say('Your own colours here are the ones {airport} had before, not a pick made in Colours.', { airport: place(state.airport) })) : null,
        dn.dayStart === dn.nightStart ? el('p', { class: 'hint strong' }, say('The day and the night start at the same time. Change one of them.')) : null
      ] : null,
      saveBar('night', ['dayNight'], function () {
        var d = now('dayNight');
        if (d.enabled && d.dayStart === d.nightStart) { note('night', 'bad', 'The day and the night cannot start at the same time.'); return; }
        saveLook('night', ['dayNight'], TABLE_BOARDS);
      })
    ], 'card-night');
  }

  // v24234 — THE MESSAGES ON THE SCROLLING BAR: ticked from ready-made ones,
  // never typed. The boards show the ticked ones in their own languages,
  // before the standard lines.
  function tickerCard() {
    var on = now('tickerMessages'), admin = canHere();
    var tick = function (id, yes) {
      var next = TICKER_MESSAGES.map(function (m) { return m.value; }).filter(function (v) { return v === id ? yes : on.indexOf(v) !== -1; });
      pickLook('tickerMessages', next, 'ticker');
    };
    return card('Messages on the scrolling bar', '', [
      el('ul', { class: 'ticks one' }, TICKER_MESSAGES.map(function (m) {
        return el('li', {}, el('label', {},
          el('input', { type: 'checkbox', id: 'tick-msg-' + m.value, checked: on.indexOf(m.value) !== -1, disabled: !admin, on: { change: function (e) { tick(m.value, !!e.target.checked); } } }),
          el('span', {}, el('b', {}, say(m.label)), m.more ? el('span', {}, say(m.more)) : null)));
      })),
      el('p', { class: 'hint' }, say('Shown in the board\'s languages, before the usual lines.')),
      saveBar('ticker', ['tickerMessages'], function () { saveLook('ticker', ['tickerMessages'], TABLE_BOARDS); })
    ], 'card-ticker');
  }

  // v24242 — THE BOARD LANGUAGES OF THE WHOLE AIRPORT: one or two, the first
  // the main one, or none of its own (the usual ones). The boards read them
  // under a TV's own languages and the languages an address names
  // (resolveLangs in board-strings.js). In Québec French is one of the two
  // and comes first, on the page, on the server and on the boards.
  function isQuebec(code) { return QUEBEC.indexOf(code) !== -1; }
  /** What a board shows when its airport has no languages of its own. */
  function usualLangs(code) {
    if (isQuebec(code)) return ['fr', 'en'];
    return ENGLISH_SPANISH.indexOf(code) !== -1 ? ['en', 'es'] : ['en', 'fr'];
  }
  /** The languages kept for an airport, as its boards read them: known ones,
   *  each once, two at most, French first in Québec. [] is none. */
  function langsOf(raw, code) {
    var out = [];
    (Array.isArray(raw) ? raw : []).forEach(function (l) {
      if (out.length < 2 && labelOf(BOARD_LANGS, l) && out.indexOf(l) === -1) out.push(l);
    });
    var fr = out.indexOf('fr');
    if (isQuebec(code) && fr > 0) { out.splice(fr, 1); out.unshift('fr'); }
    return out;
  }
  function langOption(l) {
    return el('option', { value: l.value, lang: l.value, dir: l.dir }, l.label);
  }
  /** The sentence that names the languages in order, each in its own language. */
  function langNames(list) {
    var named = function (v) {
      var l = BOARD_LANGS.filter(function (x) { return x.value === v; })[0];
      return el('span', { lang: v, dir: l.dir }, l.label);
    };
    return list.length === 1 ? sayWith('The boards show {first} only.', { first: named(list[0]) })
      : sayWith('The boards show {first}, then {second}.', { first: named(list[0]), second: named(list[1]) });
  }
  /** What is wrong with a pick of languages for an airport in our words, or ''. */
  function langsProblem(list, code) {
    if (list.length > 1 && list[0] === list[1]) return 'Pick two different languages, or one.';
    if (list.length && isQuebec(code) && list[0] !== 'fr') return 'At a Québec airport French is one of the two languages, and comes first.';
    return '';
  }
  function langsCard() {
    var code = state.airport, on = now('langs'), may = canHere(), quebec = isQuebec(code), usual = usualLangs(code);
    var main = on[0] || '', second = on[1] || '';
    var menu = function (id, label, spokenAs, value, options, pick) {
      var box = el('select', { id: id, class: 'field', disabled: !may, 'aria-label': spokenAs, on: { change: function (e) { pick(e.target.value); } } }, options);
      box.value = value;
      return el('div', { class: 'ask' }, el('label', { for: id }, label), box);
    };
    // in Québec the main language is French; one kept from before that is
    // not is still shown, so the page says what the boards do
    var mains = BOARD_LANGS.filter(function (l) { return !quebec || l.value === 'fr' || l.value === main; });
    var shown = on.length ? on : usual;
    return card('Board languages', 'departures and arrivals with the scrolling bar, gates, baggage and air traffic', [
      el('div', { class: 'pair' },
        menu('langs-main', say('Main language'), say('Main language of the boards'), main, [el('option', { value: '' }, say('The usual ones'))].concat(mains.map(langOption)), function (v) {
          // the second language made the main one swaps places with it
          var other = v === second ? main : second;
          pickLook('langs', v ? [v].concat(other && other !== v ? [other] : []) : [], 'langs');
        }),
        // a second language once there is a main one (a list that does
        // nothing is never shown)
        main ? menu('langs-second', say('Second language'), say('Second language of the boards'), second, [el('option', { value: '' }, say('None'))].concat(BOARD_LANGS.filter(function (l) { return l.value !== main; }).map(langOption)), function (v) {
          pickLook('langs', v ? [main, v] : [main], 'langs');
        }) : null),
      el('p', { class: 'big-line' }, langNames(shown)),
      quebec ? el('p', { class: 'hint strong' }, say('French comes first in Québec.')) : null,
      el('p', { class: 'hint' }, say('One TV can have its own, in Screens.')),
      saveBar('langs', ['langs'], function () {
        var list = now('langs'), problem = langsProblem(list, code);
        if (problem) { note('langs', 'bad', problem); return; }
        saveLook('langs', ['langs'], 'the boards', { langs: list.length ? list : null });
      })
    ], 'card-langs');
  }

  // ── COLOURS (v24280) ──────────────────────────────────────────────────────
  // One question, how the rows get their colours, and five ways to answer it.
  // Once one is picked the others go, and "Other ways" brings them back. The
  // rules are in colours.js; what is saved is one finished set of colours
  // (rowColours), which the sample here and the boards paint by the same code.
  // Saving a set also empties the two older choices it replaces (rowPalette,
  // theme), so none of them shows again behind it. The older own colours
  // (customColors) and the kept sets (presets) are never touched by that.

  /** Words of colours.js: a sentence, or one with names of colours in it. */
  function told(w) {
    if (typeof w === 'string') return say(w);
    var names = {};
    Object.keys(w.colours).forEach(function (k) { names[k] = say(w.colours[k]); });
    return say(w.text, names);
  }
  /** Four colours out of a kept set of seven, and seven out of four. */
  function ownOf(raw) {
    var c = fullColours(raw, paintOf('')), own = {};
    COLOUR_PARTS.forEach(function (part) { own[part.key] = c[part.kept]; });
    return own;
  }
  function sevenOf(own) {
    var c = { hdrText: COLOURS.ink(own.head) };
    COLOUR_PARTS.forEach(function (part) { c[part.kept] = own[part.key]; });
    return fullColours(c, null);
  }
  function hasOlderColours() { return Object.keys(colourSet(stored().customColors)).length > 0; }
  /** The older choice: the boards take the colours out of the logo themselves. */
  function followsLogo() { return stored().rowPalette === 'airport'; }

  /** What the rows have, a pick not saved yet first: a finished set (set), or
   *  one of the older looks (look), under the logo's own colours or not (logo). */
  function rowsNow() {
    if ('rowColours' in state.drafts && !state.drafts.rowColours) return { set: null, look: THEMES[0].value, logo: false };
    var set = now('rowColours');
    return { set: set, look: storedTheme(stored()), logo: !set && followsLogo() };
  }
  function usualRows() { var r = rowsNow(); return !r.set && !r.logo && r.look === THEMES[0].value; }
  /** A pick: a finished set, or null for the usual colours. */
  function pickRows(set) {
    var cfg = stored(), kept = LOOK.rowColours(cfg);
    var same = set ? sameThing(set, kept) : !kept && !followsLogo() && storedTheme(cfg) === THEMES[0].value;
    if (same) delete state.drafts.rowColours;
    else state.drafts.rowColours = set;
    state.lines.colours = null;
  }

  /** The colours of the airport's logo, read once for each logo, through the
   *  address of the boards that a page may look into: { reading }, { failed },
   *  or its colours and the four of the band. */
  function logoRead(again) {
    var url = logoUrl(), was = state.logoRead;
    if (was && was.url === url && !again) return was;
    var can = !!pictureUrl(url);
    var asked = state.logoRead = { url: url, colours: [], band: null, reading: can, failed: !!url && !can };
    if (!can) return asked;
    COLOURS.readLogo(BOARDS + 'logoimg?u=' + encodeURIComponent(url), /\.svg(\?|#|$)/i.test(url), root).then(function (a) {
      if (state.logoRead !== asked) return;
      state.logoRead = { url: url, colours: a ? a.colours : [], band: a ? a.band : null, reading: false, failed: !(a && a.colours.length) };
      draw();
    });
    return asked;
  }

  var LOGO_WAYS = { match: true, complement: true, accent: true };
  /** The way that is open, '' for the list of them. */
  function openWay() {
    var way = state.rows.way, set = now('rowColours');
    if (way === undefined) way = set ? set.way : followsLogo() ? 'match' : storedTheme(stored()) === 'custom' ? 'own' : '';
    return LOGO_WAYS[way] && !logoUrl() ? '' : way;
  }
  /** The five ways (two without a logo), with what is picked in each so far. */
  function rowWays() {
    var p = state.rows.pick, set = now('rowColours'), from = { lead: p.lead, acc: p.acc, one: p.one };
    var key = set && { match: 'lead', complement: 'lead', accent: 'acc', one: 'one' }[set.way];
    if (key && !from[key]) from[key] = set.from;
    return COLOURS.ways(logoRead().colours, from);
  }
  function wayOf(id) { return rowWays().filter(function (w) { return w.id === id; })[0]; }
  /** One choice of a way, or its first when it has no such one for this colour. */
  function pickOption(wayId, id) {
    var way = wayOf(wayId), o = way.options.filter(function (x) { return x.id === id; })[0] || way.options[0];
    state.rows.option[wayId] = o.id;
    pickRows(COLOURS.record(way, o, logoUrl()));
  }
  /** The four colours by hand: the ones shown, the last ones picked, the older
   *  ones of the airport, the set another way gave, or the usual ones. */
  function ownColours() {
    var set = now('rowColours'), own = {};
    if (!(set && set.way === 'own')) {
      if (state.rows.own) return state.rows.own;
      if (hasOlderColours()) return ownOf(stored().customColors);
    }
    var from = set || { odd: '#1b6fa2', even: '#1f7a93', head: COLOURS.USUAL.head, words: '#ffffff' };
    COLOUR_PARTS.forEach(function (part) { own[part.key] = from[part.key]; });
    return own;
  }
  function pickOwn(own) { state.rows.own = own; state.rows.way = 'own'; pickRows(COLOURS.ownRecord(own)); }

  function seeWay(id) {
    var set = now('rowColours');
    state.rows.way = id;
    // the way of what is shown already: nothing else is picked
    if (!(set && set.way === id)) {
      if (id === 'own') pickOwn(ownColours());
      else pickOption(id, state.rows.option[id]);
    }
    draw(); focusAgain('way-title');
  }
  function coloursCard() {
    var id = openWay(), may = canHere();
    return card('Colours', 'departures, arrivals and check-in screens', [
      !may ? presentRows() : id ? oneWay(id) : theWays(),
      saveBar('colours', ['rowColours'], function () {
        var body = { rowColours: now('rowColours'), rowPalette: '' };
        if (stored().theme || !body.rowColours) body.theme = '';
        saveLook('colours', ['rowColours'], TABLE_BOARDS, body);
      }, function () { state.rows = freshRows(); })
    ], 'card-colours');
  }
  /** Why a way that starts from the logo is not there, or not yet. */
  function logoLine() {
    var read = logoRead();
    if (!read.url) {
      return el('div', { class: 'why' }, el('p', {}, say('Three more ways take their colours from the airport\'s logo. There is no logo yet.')),
        button('Add a logo', { id: 'add-logo', on: { click: function () { goTo('airport'); } } }));
    }
    if (read.reading) return el('p', { class: 'why quiet', role: 'status' }, say('Reading the logo\'s colours...'));
    if (read.failed) {
      return el('div', { class: 'why' }, el('p', {}, say('The colours of the logo cannot be read, so only the ways without it can be used.')),
        button('Try again', { id: 'read-again', on: { click: function () { logoRead(true); draw(); } } }));
    }
    return null;
  }
  /** What the rows have now, when it is a choice older than this card, or a set
   *  from a logo that is not the one of today. */
  function beforeLine(id) {
    var set = now('rowColours'), r = rowsNow();
    if (set) {
      if (!set.logo || set.logo === logoUrl() || !logoUrl() || (id && id !== set.way)) return null;
      return el('div', { class: 'why' }, el('p', {}, say('The logo has changed since.')),
        logoRead().colours.length ? button('Match it again', { id: 'match-again', on: { click: function () {
          state.rows.way = set.way; pickOption(set.way, set.option); draw(); focusAgain('way-title');
        } } }) : null);
    }
    if (r.logo) return id === 'match' || !id ? el('p', { class: 'why' }, say('The rows follow the logo\'s colours now. A pick here replaces that.')) : null;
    return !id && !usualRows() ? el('p', { class: 'why' }, say('The boards have the look "{look}" now. A pick here replaces it.', { look: say(labelOf(THEMES, r.look)) })) : null;
  }
  /** The list: one big button for each way, with a small picture of its first choice. */
  function theWays() {
    return [
      el('p', { class: 'ask-ways' }, say('How should the rows get their colours?')),
      beforeLine(''), logoLine(),
      el('div', { class: 'ways' }, rowWays().map(function (w) {
        return el('button', { type: 'button', class: 'way', id: 'way-' + w.id, on: { click: function () { seeWay(w.id); } } },
          mini(w.options ? w.options[0].look : COLOURS.ownRecord(ownColours())),
          el('span', { class: 'way-words' }, el('b', {}, say(w.name)), el('small', {}, say(w.say))),
          el('span', { class: 'way-go', 'aria-hidden': 'true' }, '›'));
      })),
      usualRows() ? null : el('button', { type: 'button', class: 'plain-link', id: 'usual-colours', on: { click: function () { state.rows = freshRows(); state.rows.way = ''; pickRows(null); draw(); focusAgain('colours-said'); } } }, say('Back to the usual colours')),
      'rowColours' in state.drafts && !state.drafts.rowColours ? el('p', { class: 'hint', id: 'colours-said', tabindex: '-1' }, say('The usual blue and teal, as at airports that picked nothing.')) : null
    ];
  }
  function oneWay(id) {
    var w = wayOf(id);
    return [
      el('button', { type: 'button', class: 'plain-link', id: 'other-ways', on: { click: function () { state.rows.way = ''; draw(); focusAgain('way-' + id); } } }, el('span', { 'aria-hidden': 'true' }, '← '), say('Other ways')),
      el('h3', { class: 'way-title', id: 'way-title', tabindex: '-1' }, say(COLOURS.NAMES[id])),
      beforeLine(id),
      id === 'own' ? byHand() : w ? choices(w) : logoLine()
    ];
  }
  /** One way: why it works, the colour it starts from, and two to four choices. */
  function choices(w) {
    var url = logoUrl(), shown = now('rowColours');
    var on = w.options.filter(function (o) { return shown && sameThing(COLOURS.record(w, o, url), shown); })[0];
    var face = on || w.options.filter(function (o) { return o.id === state.rows.option[w.id]; })[0] || w.options[0];
    var start = function (colour) { state.rows.pick[w.key] = colour; pickOption(w.id, face.id); };
    return [
      el('div', { class: 'pairing' }, face.look.parts ? parts(face.look.parts) : face.look.wheel ? wheel(face.look.wheel) : null, el('p', {}, say(w.ask))),
      w.dots.length > 1 || w.free ? [
        el('p', { class: 'which', id: 'which-colour' }, say(w.which)),
        el('div', { class: 'dots', role: 'group', 'aria-labelledby': 'which-colour' },
          w.dots.map(function (c) {
            return el('button', { type: 'button', class: 'dot', id: 'dot-' + c.slice(1), colours: { '--c': c }, 'aria-pressed': c === w.dot ? 'true' : 'false', 'aria-label': say('{colour}, {code}', { colour: say(COLOURS.name(c)), code: c }), on: { click: function () { start(c); draw(); } } });
          }),
          w.free ? el('label', { class: 'another', for: 'one-colour' },
            el('input', { type: 'color', id: 'one-colour', value: w.dot, on: {
              // the sample follows while the colour is being looked for; the card is drawn again once it is found
              input: function (e) { start(hex(e.target.value, w.dot)); paintSample(); },
              change: function (e) { start(hex(e.target.value, w.dot)); draw(); }
            } }), el('span', {}, say('Another'))) : null)] : null,
      el('div', { class: 'options' + (w.options.length % 2 ? '' : ' even') }, w.options.map(function (o) {
        return el('button', { type: 'button', class: 'option', id: 'option-' + o.id, 'aria-pressed': o === on ? 'true' : 'false', on: { click: function () { pickOption(w.id, o.id); draw(); } } },
          mini(o.look), el('span', {}, el('b', {}, told(o.name)), o.more ? el('small', {}, say(o.more)) : null));
      })),
      face.note || w.note ? el('p', { class: 'why' }, say(face.note || w.note)) : null
    ];
  }
  /** Someone who may not change it sees what there is, and nothing to press. */
  function presentRows() {
    var r = rowsNow(), name, more = '';
    if (r.set) { name = say(COLOURS.NAMES[r.set.way]); more = optionName(r.set); }
    else if (r.logo) { name = say(COLOURS.NAMES.match); more = say('The rows follow the logo\'s colours.'); }
    else if (r.look === 'custom') name = say(COLOURS.NAMES.own);
    else name = usualRows() ? say('The usual blue and teal') : say(labelOf(THEMES, r.look));
    return el('div', { class: 'present', id: 'colours-now' }, mini(paintedRows()), el('span', { class: 'way-words' }, el('b', {}, name), more ? el('small', {}, more) : null));
  }
  /** What a stored set was called when it was picked, or '' when the logo says something else now. */
  function optionName(set) {
    var from = { lead: set.from, acc: set.from, one: set.from }, found = '';
    if (set.way !== 'own') [logoRead().colours, [set.from]].forEach(function (logo) {
      COLOURS.ways(logo, from).forEach(function (w) {
        if (w.id === set.way) w.options.forEach(function (o) { if (!found && o.id === set.option && o.look.odd === set.odd && o.look.even === set.even) found = told(o.name); });
      });
    });
    return found;
  }

  // the small pictures: rows (with the bar at their edge), the wheel, 60-30-10
  function mini(set) {
    var row = function (c) { return el('i', { class: set.touch2 ? 'edged' : '', colours: { '--c': c, '--edge': set.touch2 } }); };
    var top = set.line && set.line.length ? set.line : [set.head];
    return el('span', { class: 'mini', 'aria-hidden': 'true' },
      el('i', { class: 'mini-top' }, top.map(function (c) { return el('i', { colours: { '--c': c } }); })), row(set.odd), row(set.even), row(set.odd));
  }
  function drawing(tag, about, kids) {
    var node = doc.createElementNS(SVG, tag);
    Object.keys(about).forEach(function (k) { node.setAttribute(k, about[k]); });
    add(node, kids || []);
    return node;
  }
  /** The colour wheel with these colours marked, the first one tied to the others. */
  function wheel(list) {
    var spot = function (degrees, far) { var t = (degrees - 90) * Math.PI / 180; return (60 + far * Math.cos(t)).toFixed(1) + ' ' + (60 + far * Math.sin(t)).toFixed(1); };
    var ring = [];
    for (var i = 0; i < 24; i++) {
      var a = i * 15 - 7.6, b = i * 15 + 7.6;
      ring.push(drawing('path', { fill: COLOURS.at(i * 15, 0.85, 0.52), d: 'M' + spot(a, 52) + 'A52 52 0 0 1 ' + spot(b, 52) + 'L' + spot(b, 34) + 'A34 34 0 0 0 ' + spot(a, 34) + 'Z' }));
    }
    var marks = list.map(function (c) { return spot(COLOURS.place(c), 43); });
    return drawing('svg', { class: 'wheel', viewBox: '0 0 120 120', role: 'img', 'aria-label': say('Colour wheel: {colours}', { colours: list.map(function (c) { return say(COLOURS.inside(c)); }).join(', ') }) }, ring.concat(
      marks.slice(1).map(function (m) { return drawing('path', { d: 'M' + marks[0] + 'L60 60L' + m, stroke: 'currentColor', 'stroke-width': '2.5', fill: 'none' }); }),
      marks.map(function (m, n) { var xy = m.split(' '); return drawing('circle', { cx: xy[0], cy: xy[1], r: '10', fill: list[n], stroke: '#ffffff', 'stroke-width': '3' }); })));
  }
  function parts(p) {
    return el('span', { class: 'parts', role: 'img', 'aria-label': say('60% rows, 30% titles and band, 10% accent') },
      ['60', '30', '10'].map(function (n, i) { return el('i', { class: 'part-' + n, colours: { '--c': p[i], '--ink': COLOURS.ink(p[i]) } }, n); }));
  }

  /** My own colours: four colours, and the sets kept at this airport. */
  function byHand() {
    var own = ownColours(), sets = presetsOf(stored());
    // A set is the one in use when the four colours it gives are the same.
    var match = sets.filter(function (p) { return sameThing(ownOf(p.colors), own); })[0];
    var shown = state.allSets ? sets : sets.slice(0, 8);
    if (match && shown.indexOf(match) === -1) shown = shown.concat(match);
    var hard = ['odd', 'even'].some(function (k) { return COLOURS.contrast(own.words, own[k]) < 4.5; });
    return [
      el('div', { class: 'own' }, COLOUR_PARTS.map(function (part) { return colourField(part, own); })),
      hard ? el('p', { class: 'why', id: 'hard-to-read' }, say('These words are hard to read on one of the rows, so they turn dark or white there.')) : null,
      ['odd', 'even'].some(function (k) { return COLOURS.statusLike(own[k]); }) ? el('p', { class: 'why' }, say('A red, orange or yellow row looks like Cancelled, Final call or Delayed.')) : null,
      nameSet(own),
      sets.length ? el('div', { class: 'sets' },
        el('h3', {}, say('Your colour sets at {airport}', { airport: airportName(state.airport) })),
        el('div', { class: 'chips' }, shown.map(function (p, i) {
          var on = p === match, id = 'set-' + i;
          return el('label', { class: 'chip' + (on ? ' on' : ''), for: id },
            el('input', { type: 'radio', id: id, name: 'colour-sets', checked: on, on: { change: function () { pickOwn(ownOf(p.colors)); draw(); } } }),
            mini(ownOf(p.colors)), el('span', { class: 'chip-name' }, tidy(p.name) || say('No name')), on ? el('span', { class: 'badge' }, icon('tick')) : null);
        })),
        el('div', { class: 'actions left' },
          sets.length > 8 ? button(state.allSets ? 'Show fewer' : later('Show all {n}', { n: sets.length }), { id: 'all-sets', on: { click: function () { state.allSets = !state.allSets; draw(); } } }) : null,
          button('Remove a set', { id: 'remove-sets', on: { click: openSets } }))) : null
    ];
  }
  function colourField(part, own) {
    var id = 'colour-' + part.key;
    var set = function (v) {
      v = hex(v);
      if (!v) { note('colours', 'bad', 'A colour is # and six letters or numbers, like #0d4d8b.'); return false; }
      var next = {};
      COLOUR_PARTS.forEach(function (p) { next[p.key] = p.key === part.key ? v : own[p.key]; });
      pickOwn(next);
      return true;
    };
    return el('div', { class: 'colour' },
      el('input', { type: 'color', id: id, value: own[part.key], 'aria-label': say('{part}, pick a colour', { part: say(part.label) }), on: {
        input: function (e) { if (set(e.target.value)) paintSample(); },
        change: function (e) { if (set(e.target.value)) draw(); }
      } }),
      el('label', { for: id + '-code' }, say(part.label)),
      el('input', { type: 'text', id: id + '-code', class: 'field code', value: own[part.key], maxlength: '7', spellcheck: 'false', autocomplete: 'off', on: { change: function (e) { if (set(tidy(e.target.value).replace(/^([0-9a-f]{6})$/i, '#$1'))) draw(); } } }));
  }
  function nameSet(own) {
    var field;
    var press = function () {
      var name = tidy(field.value).slice(0, 40), taken = setCalled(presetsOf(stored()), name);
      if (!name) { note('sets', 'bad', 'Give the set a name first.'); field.focus(); return; }
      // v24247 — one name, one set
      if (taken) { note('sets', 'bad', later('There is a set called "{name}" already. Give this one another name.', { name: tidy(taken.name) })); field.focus(); return; }
      keepSet(name, own);
    };
    field = el('input', { type: 'text', id: 'set-name', class: 'field', maxlength: '40', placeholder: say('Name, like Night'), 'aria-label': say('Name of the set'), value: state.setName || '', on: { input: function () { state.setName = field.value; }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); press(); } } } });
    return el('div', { class: 'own-name' }, el('div', { class: 'together' }, field, button('Keep these as a set', { id: 'keep-set', on: { click: press } })), line('sets'));
  }
  /** The sets are one list on the server, replaced whole: read it, change one. */
  function setsChange(line, words, edit, kept, after, what) {
    var code = state.airport;
    return save({
      line: line, record: 'airport:' + code, airport: code, words: words, what: what,
      send: function () {
        return readAirport(code).then(function (cfg) {
          return { method: 'PUT', path: '/api/airport-config/' + code, body: { presets: edit(Array.isArray(cfg.presets) ? cfg.presets : []) } };
        });
      },
      kept: function (a) { return kept(presetsOf(a.config)); },
      done: function (a) { takeConfig(code, a.config); }, after: after
    });
  }
  function keepSet(name, own) {
    var made = Date.now(), set = { id: 'p_' + made + '_' + Math.random().toString(36).slice(2, 6), name: name, colors: sevenOf(own), savedAt: made };
    setsChange('sets', later('Kept as "{name}" for {airport}. The boards do not change until you press Save.', { name: name, airport: placed(state.airport) }),
      function (list) { return list.concat(set); },
      function (list) { return list.some(function (p) { return p.id === set.id; }); },
      function () { state.setName = ''; state.allSets = true; });
  }
  function openSets() {
    state.lines['drop-set'] = null;
    openPanel({
      title: 'Remove a colour set', draw: function () {
        var sets = presetsOf(stored()), repeats = repeatsIn(sets);
        return [
          el('p', { class: 'quiet' }, say('This takes a set off the list for {airport}. The colours on the boards stay as they are.', { airport: place(state.airport) })),
          // v24247 — the repeats, all at once, with one question
          repeats ? el('div', { class: 'actions left' }, button(later('Remove the repeated sets ({n})', { n: repeats }), { id: 'drop-repeats', on: { click: function () { dropRepeats(repeats); } } }, 'quiet-danger')) : null,
          repeats ? el('p', { class: 'hint' }, say('A repeated set has the same name and the same colours as a set above it in the list. The first of each stays.')) : null,
          line('drop-set'),
          sets.length ? el('ul', { class: 'rows' }, sets.map(function (p, i) {
            return el('li', {}, mini(ownOf(p.colors)),
              el('span', { class: 'row-words' }, el('b', {}, tidy(p.name) || say('No name')), p.savedAt ? el('span', {}, say('Kept {date}', { date: when(Number(p.savedAt)) })) : null),
              button('Remove', { id: 'drop-' + i, 'aria-label': say('Remove {name}', { name: tidy(p.name) || say('this set') }), on: { click: function () { dropSet(p); } } }, 'quiet-danger'));
          })) : el('p', {}, say('There are no sets.'))
        ];
      }
    });
  }
  function dropRepeats(n) {
    question({
      title: function () { return count(n, 'Remove {n} repeated set?', 'Remove {n} repeated sets?'); }, keepOthers: true, yes: 'Remove them',
      body: ['Each has the same name and the same colours as a set above it in the list. The first of each stays.', 'They cannot be brought back. The boards do not change.'],
      run: function () {
        setsChange('drop-set', later('Removed the repeated sets from {airport}. The first of each stays.', { airport: placed(state.airport) }),
          withoutRepeats, function (list) { return repeatsIn(list) === 0; }, null, 'Removing the repeated sets');
      }
    });
  }
  function dropSet(p) {
    var name = tidy(p.name) || later('No name');
    question({
      title: later('Remove "{name}"?', { name: name }), body: 'It cannot be brought back. The boards do not change.', yes: 'Remove it', keepOthers: true,
      run: function () {
        setsChange('drop-set', later('Removed "{name}" from {airport}.', { name: name, airport: placed(state.airport) }),
          function (list) { return list.filter(function (x) { return !x || x.id !== p.id; }); },
          function (list) { return !list.some(function (x) { return x.id === p.id; }); }, null, later('Removing the set "{name}"', { name: name }));
      }
    });
  }

  function fontItem(key) {
    for (var i = 0; i < FONTS.length; i++) for (var j = 0; j < FONTS[i].items.length; j++) if (FONTS[i].items[j].value === key) return FONTS[i].items[j];
    return null;
  }
  function fontMenu(id, value, disabled, change) {
    var known = !!fontItem(value);
    var menu = el('select', { id: id, class: 'field', disabled: disabled, 'aria-label': say('Font'), on: { change: function () { change(menu.value); } } },
      known ? null : el('option', { value: value }, say('Another font (kept until you pick one here)')),
      FONTS.map(function (g) {
        return el('optgroup', { label: say(g.group) }, g.items.map(function (f) { return el('option', { value: f.value }, say(f.label)); }));
      }));
    menu.value = value;
    return menu;
  }
  /** The typeface a font is one of, or null. */
  function fontGroup(key) {
    for (var i = 0; i < FONTS.length; i++) if (FONTS[i].items.some(function (f) { return f.value === key; })) return FONTS[i];
    return null;
  }
  /** v24285 — the typeface first, then its weight (or, for Bricolage, its width: group.wide). */
  function fontCard() {
    var font = now('font'), group = fontGroup(font), may = canHere(), code = state.airport;
    if (may && stored().boardDesigns && !state.pins[code]) loadPins(code);
    // a board here has a font of its own: Save is there for the font shown too
    var own = may && !!group && !!state.pins[code] && state.pins[code].data === true;
    var face = el('select', { id: 'font-face', class: 'field', disabled: !may, 'aria-label': say('Typeface'), on: { change: function (e) {
      var g = FONTS.filter(function (x) { return x.group === e.target.value; })[0];
      if (g) pickLook('font', g.items[0].value, 'font');
    } } }, group ? null : el('option', { value: '' }, say('Another font (kept until you pick one here)')),
      FONTS.map(function (g) { return el('option', { value: g.group }, say(g.group)); }));
    face.value = group ? group.group : '';
    var step = group && group.items.length > 1 ? el('select', { id: 'font', class: 'field', disabled: !may, 'aria-label': say(group.wide ? 'Width' : 'Weight'), on: { change: function (e) { pickLook('font', e.target.value, 'font'); } } },
      group.items.map(function (f) { return el('option', { value: f.value }, say(f.step)); })) : null;
    if (step) step.value = font;
    return card('Font', 'every board (departures, arrivals, gates and baggage)', [
      el('div', { class: 'pair' },
        el('div', { class: 'ask' }, el('label', { for: 'font-face' }, say('Typeface')), face),
        step ? el('div', { class: 'ask' }, el('label', { for: 'font' }, say(group.wide ? 'Width' : 'Weight')), step) : null),
      own ? el('p', { class: 'hint' }, say('A board here shows a Studio design with a font of its own. Save puts the font above on that board too.')) : null,
      saveBar('font', ['font'], function () { saveLook('font', ['font'], 'every screen', { font: font }); }, null, own),
      isAdmin() ? el('div', { class: 'actions left' }, button('The same font at other airports', { id: 'many-fonts', on: { click: openFonts } })) : null
    ], 'card-font');
  }

  /** One font for many airports, with the way back. */
  function openFonts() {
    var chosen = {}, font = now('font');
    if (!fontItem(font)) font = 'orion-nord';
    chosen[state.airport] = true;
    state.lines.many = null;
    loadFonts(true);
    var panel = openPanel({
      title: 'The same font at many airports', wide: true,
      draw: function () {
        var box = state.fonts;
        if (!box || !ready(box)) return waiting(box, 'the fonts of the airports', function () { loadFonts(true); panel.draw(); });
        var have = plainObject(box.data.airports), last = box.data.last && !box.data.last.corrupt ? box.data.last : null;
        var codes = AIRPORTS.filter(function (a) { return chosen[a[0]]; }).map(function (a) { return a[0]; });
        var all = function (on) { AIRPORTS.forEach(function (a) { if (on) chosen[a[0]] = true; else delete chosen[a[0]]; }); panel.draw(); };
        // once sent, nothing stays ticked: pressing again would send the
        // whole set again, over the undo of the ones that changed
        var untick = function () { Object.keys(chosen).forEach(function (c) { delete chosen[c]; }); };
        return [
          el('p', { class: 'quiet' }, say('Changes every board at the airports you tick: departures, arrivals, gates and baggage.')),
          el('label', { class: 'over', for: 'many-font' }, say('Font')),
          fontMenu('many-font', font, false, function (v) { font = v; panel.draw(); }),
          el('div', { class: 'between' }, el('b', {}, count(codes.length, '{n} airport ticked', '{n} airports ticked')),
            el('span', { class: 'actions' }, button('Tick all', { id: 'tick-all', on: { click: function () { all(true); } } }), button('Clear', { id: 'tick-none', on: { click: function () { all(false); } } }))),
          el('ul', { class: 'ticks' }, airportChoices().map(function (a) {
            var c = a[0], now = plainObject(have[c]);
            return el('li', {}, el('label', {}, el('input', { type: 'checkbox', id: 'tick-' + c, checked: !!chosen[c], on: { change: function (e) { if (e.target.checked) chosen[c] = true; else delete chosen[c]; panel.draw(); } } }),
              el('span', {}, el('b', {}, place(c)), el('span', {}, now.error ? say('Cannot be read') : fontLabel(now.font)))));
          })),
          last ? el('p', { class: 'hint' }, count(Number(last.count) || 0, 'Last time: {font} at {n} airport, {date}.', 'Last time: {font} at {n} airports, {date}.', { font: fontLabel(last.font), date: when(last.at) }) + (last.undone ? ' ' + say('It was undone.') : '')) : null,
          line('many'),
          state.fontRetry ? el('div', { class: 'actions left' }, button(later('Try again at {airports}', { airports: state.fontRetry.codes.join(', ') }), { id: 'retry-fonts', on: { click: function () { putFonts(state.fontRetry.font, state.fontRetry.codes, true); } } })) : null,
          el('div', { class: 'actions foot' },
            last && !last.undone ? button('Undo the last one', { id: 'undo-fonts', on: { click: function () { undoFonts(last); } } }) : null,
            button(function () { return count(codes.length, 'Put this font at {n} airport', 'Put this font at {n} airports'); }, { id: 'put-fonts', disabled: !codes.length, on: { click: function () { putFonts(font, codes, false, untick); } } }, 'primary'))
        ];
      }
    });
  }
  /** What the server did at each airport asked for. A missing answer is a failure. */
  function fontResults(a, font, codes) {
    var by = {};
    (Array.isArray(a.results) ? a.results : []).forEach(function (r) { if (r && typeof r.code === 'string') by[r.code] = r; });
    var changed = [], failed = [];
    codes.forEach(function (c) {
      var r = by[c];
      if (r && r.ok && r.to === font) changed.push(c);
      else failed.push({ code: c, why: function () { return r ? serverReason(tidy(r.error).slice(0, 60)) : say('no answer'); } });
    });
    return { changed: changed, failed: failed };
  }
  function putFonts(font, codes, retry, sent) {
    question({
      title: function () { return retry ? count(codes.length, 'Try again at {n} airport?', 'Try again at {n} airports?') : count(codes.length, 'Change the font at {n} airport?', 'Change the font at {n} airports?'); }, plain: true, keepOthers: true,
      body: [later('Font: {font}.', { font: function () { return fontLabel(font); } }), later('At: {airports}.', { airports: function () { return codes.map(airportName).join(', '); } }),
        retry ? function () { return count(codes.length, 'Undo will then cover this airport only, not the ones changed before.', 'Undo will then cover these {n} airports only, not the ones changed before.'); } : 'You can undo it here afterwards.'],
      yes: retry ? 'Try again' : 'Change the font',
      run: function () {
        save({
          line: 'many', record: 'fonts', what: 'The font at many airports', where: function () { return count(codes.length, 'every screen at {n} airport', 'every screen at {n} airports'); },
          send: function () { if (sent) sent(); return { method: 'POST', path: '/api/bulk-font', body: { font: font, airports: codes } }; },
          // an answer for each airport, even when some did not change
          kept: function (a) { return Array.isArray(a.results) && a.results.length > 0; },
          done: function (a) {
            var r = fontResults(a, font, codes), u = plainObject(a.undo);
            a.results.forEach(function (x) { if (x && (x.ok || x.designs)) takePins(x.code, x.designs); });
            if (r.changed.length) takeFonts(r.changed.map(function (c) { return [c, font]; }), u.id ? { id: u.id, at: u.at, count: u.count, font: font } : null);
            // only the ones that failed may go again: sending the whole set
            // again would write over the undo of the ones that changed
            state.fontRetry = r.failed.length ? { font: font, codes: r.failed.map(function (f) { return f.code; }) } : null;
          },
          told: function (a) {
            var r = fontResults(a, font, codes);
            if (!r.failed.length) return null;
            return ['bad', function () {
              var not = r.failed.map(function (f) { var why = f.why(); return f.code + (why ? ' (' + why + ')' : ''); }).join(', ');
              return (r.changed.length ? say('Changed at {n} of {all}: {airports}.', { n: r.changed.length, all: codes.length, airports: r.changed.join(', ') }) + ' ' + say(SOON) : say('Changed at none of the {all}.', { all: codes.length })) +
                ' ' + say('Not changed: {airports}.', { airports: not });
            }];
          }
        }).then(function (ok) { if (!ok) loadFonts(true); });
      }
    });
  }
  function undoFonts(last) {
    question({
      title: 'Undo the last font change?', plain: true, keepOthers: true,
      body: [function () { return count(Number(last.count) || 0, 'The {n} airport goes back to the font each had before.', 'The {n} airports go back to the font each had before.'); }, 'An airport whose font was changed since then keeps the newer one.'],
      yes: 'Undo it',
      run: function () {
        save({
          line: 'many', record: 'fonts', words: later('Undone. {when}', { when: later(SOON) }), busy: 'Undoing...',
          send: function () { return { method: 'POST', path: '/api/bulk-font/undo', body: { id: last.id } }; },
          kept: function (a) { return a.success === true && !Number(a.failed); },
          done: function (a) {
            var back = (Array.isArray(a.results) ? a.results : []).filter(function (r) { return r && r.status === 'restored'; });
            back.forEach(function (r) { if (r.designs) takePins(r.code, r.designs); });
            takeFonts(back.map(function (r) { return [r.code, r.to]; }), { id: last.id, at: last.at, count: last.count, font: last.font, undone: true });
          }
        }).then(function (ok) { if (!ok) loadFonts(true); });
      }
    });
  }
  /** The server's list lags a minute behind, so what it just answered is used. */
  function takeFonts(pairs, last) {
    var box = ready(state.fonts) ? state.fonts.data : {}, airports = {}, have = plainObject(box.airports);
    Object.keys(have).forEach(function (c) { airports[c] = have[c]; });
    pairs.forEach(function (p) {
      airports[p[0]] = { font: p[1] };
      var cfg = state.config[p[0]];
      if (ready(cfg)) {
        var next = {};
        Object.keys(cfg.data).forEach(function (k) { next[k] = cfg.data[k]; });
        next.font = p[1];
        takeConfig(p[0], next);
      }
    });
    delete state.drafts.font;
    state.fonts = fresher({ airports: airports, last: last || box.last });
  }

  // ── THE SAMPLE ────────────────────────────────────────────────────────────
  // The airline, its code and its picture (logos/airline-tiles on the boards),
  // the number, where to, its code, the gate and what the status says. The rows
  // that say Final call and Delayed have the colours of the boards' status rows.
  var SAMPLE_FLIGHTS = [
    ['Air Canada', 'AC', 'ACA', '1606', 'Toronto', 'YYZ', '4', 'On time'],
    ['Porter', 'PD', 'PTR', '2294', 'Ottawa', 'YOW', '3', 'On time'],
    ['WestJet', 'WS', 'WJA', '813', 'Calgary', 'YYC', '1', 'Final call', 'final'],
    ['Air Canada', 'AC', 'ACA', '8996', 'Montréal', 'YUL', '4', 'On time'],
    ['Flair', 'F8', 'FLE', '602', 'Toronto', 'YYZ', '5', 'Delayed', 'delayed'],
    ['Porter', 'PD', 'PTR', '2296', 'Halifax', 'YHZ', '3', 'On time'],
    ['Air Canada', 'AC', 'ACA', '7993', 'Québec', 'YQB', '2', 'On time'],
    ['WestJet', 'WS', 'WJA', '655', 'Edmonton', 'YEG', '1', 'On time']
  ];
  /** The grounds of the rows and of the titles as they are now or as picked:
   *  a finished set, the older colours of the logo, or a look. */
  function paintedRows() {
    var r = rowsNow();
    if (r.set) return r.set;
    var paint = r.look === 'custom' ? fullColours(stored().customColors, paintOf('')) : paintOf(r.look);
    var out = { odd: paint.rowOdd, even: paint.rowEven, head: '', words: paint.text, touch: '', touch2: '', line: [] };
    var plan = r.logo && logoRead().band ? COLOURS.logoRows(logoRead().band) : null;
    if (plan) out.head = plan.head;
    if (plan && plan.rows) { out.odd = plan.odd; out.even = plan.even; out.words = '#ffffff'; }
    // a look has the grey bar of the boards over its rows
    if (!out.head) { out.head = paint.bg; out.grey = paint.hdrText; }
    return out;
  }
  /** The sample alone, while a colour is being looked for (its field is not drawn again). */
  function paintSample() { var side = byId('sample-side'); if (side) fill(side, sampleCard()); }
  function sampleCard() {
    var rows = paintedRows(), set = rowsNow().set, custom = !set && rowsNow().look === 'custom';
    var f = fontItem(now('font')), size = now('logoSize'), px = ROW_SIZES.filter(function (s) { return s.value === size; })[0].px;
    var hideCode = now('hideAirlinePrefix'), logoOnly = now('airlineStyle') === 'emblem', noWeather = now('hideWeather');
    // A finished set is painted by the code of the boards. An older look keeps
    // the rule it has there: only own colours go through a floor (readable).
    var on = COLOURS.painted(rows), ink = custom ? readable : function (words) { return words; };
    var words = set ? [on.on[0].words, on.on[1].words] : [ink(rows.words, rows.odd), ink(rows.words, rows.even)];
    var titleInk = rows.grey ? ink(rows.grey, rows.head) : set ? on.titles : '#ffffff';
    var changed = custom && (words[0] !== rows.words || words[1] !== rows.words || (rows.grey && titleInk !== rows.grey));
    var titles = [say('Airline'), say('Flight'), noWeather ? null : say('Weather'), say('Destination'), say('Gate'), say('Status')];
    var read = logoRead(), band = read.band ? COLOURS.bandEnds(read.band) : [], logo = pictureUrl(logoUrl());
    // A pick not saved yet is shown on a board through the link, for one load:
    // its colours (?rowlook=), or the usual ones in place of a set or of the
    // logo's (?rowpal=off). Languages picked are named too (?langs=, v24242).
    var draft = 'rowColours' in state.drafts;
    var rowsTry = !draft ? '' : set ? '&rowlook=' + COLOURS.lookAddress(set) : '&rowpal=off';
    var langsTry = 'langs' in state.drafts ? '&langs=' + (now('langs').length ? now('langs') : usualLangs(state.airport)).join(',') : '';
    return el('section', { class: 'card sample', 'aria-label': say('Sample of a departures board') },
      el('div', { class: 'between' }, el('h2', {}, say('Sample')), el('span', { class: 'tag' }, lookDrafts() ? say('With your picks, not saved yet') : say('As it is now'))),
      el('div', {
        class: 'board size-' + size + (logoOnly ? ' logos' : '') + (noWeather ? ' no-weather' : '') + (rows.grey ? ' grey-titles' : '') + (rows.touch2 ? ' edged' : '') + (now('floor') === '' ? ' earth' : ''),
        colours: {
          '--odd': rows.odd, '--even': rows.even, '--head': rows.head, '--edge': rows.touch2, '--ink-titles': titleInk,
          '--ink-odd': words[0], '--ink-even': words[1], '--code-odd': on.on[0].code, '--code-even': on.on[1].code,
          '--gate-odd': set ? on.on[0].gate : words[0], '--gate-even': set ? on.on[1].gate : words[1],
          '--b1': band[0], '--b2': band[1], '--b3': band[2], '--b4': band[3],
          '--board-font': f ? f.family + ', sans-serif' : 'sans-serif'
        }
      },
        el('div', { class: 'band' + (band.length ? ' worn' : '') }, el('b', {}, say('Departures')),
          el('span', { class: 'band-mid' }, logo ? picture(logo, state.airport) : state.airport), el('b', {}, '10:10')),
        rows.line.length ? el('div', { class: 'thin' }, rows.line.map(function (c) { return el('i', { colours: { '--c': c } }); })) : null,
        el('div', { class: 'flight titles' }, titles.map(function (t, i) { return t ? el('span', { class: 'c' + i }, t) : null; })),
        el('div', { class: 'flights' }, SAMPLE_FLIGHTS.slice(0, Math.floor(300 / px)).map(function (r, n) {
          return el('div', { class: 'flight ' + (r[8] || (n % 2 ? 'even' : 'odd')) },
            el('span', { class: 'c0' }, emblem(r), logoOnly ? null : el('span', {}, r[0])),
            el('span', { class: 'c1' }, (hideCode ? '' : r[1]) + r[3]),
            noWeather ? null : el('span', { class: 'c2' }, icon('sun'), '4°'),
            el('span', { class: 'c3' }, r[4], el('i', { class: 'bar' }, '|'), el('b', { class: 'to-code' }, r[5])),
            el('span', { class: 'c4' }, r[6]), el('span', { class: 'c5' }, say(r[7])));
        })),
        el('div', { class: 'floor' })),
      el('p', { class: 'hint' }, say('Made-up flights. Orange and yellow rows say Final call and Delayed, so they never change.')),
      changed ? el('p', { class: 'hint strong' }, say('Some of these words are too close to the colour behind them to be read, so the boards draw them in black or white, as here.')) : null,
      // v24242 — the drawing is in the language of this page whatever the
      // languages of the boards; a pick not saved yet is shown on a board
      // through the link (?langs=). A font this page has not got is not drawn either.
      !f || f.notDrawn || 'langs' in state.drafts ? el('p', { id: 'sample-langs', class: 'hint strong' }, say('Not drawn here: see the board.')) : null,
      // no address shows the usual colours over a look that is stored
      draft && !set && storedTheme(stored()) !== THEMES[0].value ? el('p', { class: 'hint strong' }, say('The link below shows the usual colours once they are saved.')) : null,
      // the link shows at every width (settings.css keeps .board-link)
      el('p', { class: 'hint board-link' }, el('a', { id: 'open-board', href: BOARDS + 'fids?ap=' + state.airport + rowsTry + langsTry, target: '_blank', rel: 'noopener noreferrer' }, say('Open the departures board in a new tab'))));
  }
  /** The picture of an airline, over the first letter of its code for when it does not come. */
  function emblem(r) {
    return el('i', { class: 'emblem' }, r[1].charAt(0),
      el('img', { src: BOARDS + 'logos/airline-tiles/' + r[2] + '.svg', alt: '', decoding: 'async', on: { error: function (e) { e.target.hidden = true; } } }));
  }

  // ── DESIGN ────────────────────────────────────────────────────────────────
  // The Display Studio is a page of the boards site, the one designer since
  // v24238 (the Template Designer is retired: /designer now lands on the
  // Studio). It opens for the airport chosen here (?ap=, the boards' rule),
  // where an Admin or a Manager of that airport saves and publishes and
  // everyone else looks. Which design a TV plays is chosen in its window under
  // Screens. Nothing here saves.
  function studioAddress(code) { return BOARDS + 'studio/?ap=' + encodeURIComponent(code) + '&from=settings'; }
  function designView() {
    var code = state.airport;
    return [el('h1', {}, say('Design')),
      el('p', { class: 'lede' }, say('Make your own screen: what it says, its pictures and its colours.')),
      el('div', { class: 'cards single' },
        card('Display Studio', null, [
          el('p', {}, say('Make a flight list, a gate screen, a baggage belt screen or a check-in screen for {airport}, and put it on a TV. Your designs are kept there.', { airport: place(code) })),
          el('p', {}, say('To change which TV shows a design, open Screens here and press Change beside the TV.')),
          el('p', { class: 'hint' }, el('a', { id: 'open-studio', href: studioAddress(code), target: '_blank', rel: 'noopener noreferrer' }, say('Open the Display Studio in a new tab')))
        ], 'card-open-studio'))];
  }

  // ── AIRPORT ───────────────────────────────────────────────────────────────
  function airportView() {
    var code = state.airport, box = state.config[code];
    var top = heading(later('Airport: {airport}', { airport: placed(code) }), 'Its name and logo on the boards, and whether it is in dry dock.', canChange(code), true);
    // v24285 — the name only shows on the boards while there is no logo
    return [top, el('div', { class: 'cards single' },
      ready(box) ? [logoUrl() ? null : nameCard(), logoCard()] : waiting(box, later('the settings of {airport}', { airport: placed(code) }), loadConfig),
      dockCard())];
  }
  function nameCard() {
    var code = state.airport, kept = tidy(stored().displayName), field;
    var press = function () {
      var name = tidy(field.value).slice(0, 60);
      if (name === kept) { note('name', '', ''); return; }
      save(airportChange('name', code, { displayName: name }, boardsAt(TABLE_BOARDS, code), {
        after: function () { state.nameDraft = null; }
      }));
    };
    field = el('input', {
      type: 'text', id: 'name', class: 'field', maxlength: '60', placeholder: say('The usual name'), disabled: !canChange(code), 'aria-label': say('Airport name'),
      value: state.nameDraft && state.nameDraft.code === code ? state.nameDraft.text : kept,
      on: { input: function (e) {
        // drawn again only when Not saved yet comes or goes, so typing is not
        // slowed, and never in the middle of an accent being composed
        state.nameDraft = { code: code, text: field.value };
        if (!e.isComposing) tagNow();
      }, compositionend: function () { state.nameDraft = { code: code, text: field.value }; tagNow(); },
      keydown: function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); press(); } } }
    });
    function tagNow() { if (nameTyped() !== !!byId('name-not-yet')) draw(); }
    return card('Airport name', 'departures and arrivals', [
      el('div', { class: 'together' }, field, canChange(code) ? button('Save', { id: 'save-name', on: { click: press } }, 'primary') : null),
      canChange(code) && nameTyped() ? el('p', { class: 'not-yet', id: 'name-not-yet' }, say('Not saved yet')) : null,
      el('p', { class: 'hint' }, say('Under the airport code at the top of the board. Leave it empty for the usual name.')),
      line('name')
    ]);
  }
  function logoUrl() { var l = plainObject(stored().logo); return typeof l.url === 'string' ? l.url : ''; }
  function logoCard() {
    var code = state.airport, url = logoUrl(), shown = pictureUrl(url), admin = canChange(code);
    return card('Airport logo', 'all boards but the gates', [
      el('div', { class: 'logo-now' }, shown ? picture(shown, say('The logo of {airport}', { airport: place(code) })) : el('span', { class: 'quiet' }, url ? say('There is a logo, kept somewhere this page cannot show.') : say('No logo. The boards show the airport code and its name.'))),
      admin ? el('div', { class: 'actions left' },
        button('Pick from the library', { id: 'logo-pick', on: { click: function () { pickLogo(code); } } }),
        uploadButton('logo-file', 'Upload a logo', fileTypes('logo'), function (file) { uploadLogo(code, file); }),
        url ? button('Remove the logo', { id: 'logo-remove', on: { click: function () { removeLogo(code); } } }, 'quiet-danger') : null) : null,
      admin ? el('p', { class: 'hint', id: 'logo-file-words' }, say('PNG, JPEG, WebP, GIF or SVG, shown on white.')) : null,
      line('logo'),
      url ? [
        el('h3', {}, say('Logo size')),
        choice({ id: 'logo-size', label: 'Logo size', options: LOGO_SIZES, value: logoSize(), disabled: !admin, pick: function (v) { pickLogoSize(code, v); } }),
        el('p', { class: 'hint' }, say('Large fills the band. Medium and Small leave more white around the logo.')),
        line('logo-size')
      ] : null
    ]);
  }
  function logoSize() { return pick(LOGO_SIZES, plainObject(stored().logo).size || ''); }
  /** The logo kept as it is (its picture, place and the rest), at this size. */
  function pickLogoSize(code, size) {
    if (size === logoSize()) return Promise.resolve(true);
    // the baggage and air traffic bands follow the size too (display-overrides.css)
    var change = airportChange('logo-size', code, {}, boardsAt(LOGO_BOARDS, code));
    change.send = function () {
      return readAirport(code).then(function (cfg) {
        var old = plainObject(cfg.logo), logo = {};
        // the logo was taken off since this page read it
        if (!old.url) throw new Trouble(404);
        Object.keys(old).forEach(function (k) { logo[k] = old[k]; });
        logo.size = size;
        change.sent = logo;
        return { method: 'PUT', path: '/api/airport-config/' + code, body: { logo: logo } };
      });
    };
    change.kept = function (a) { return sameThing(plainObject(a.config).logo, change.sent); };
    // the choice shows what is kept, whether this was or not
    return save(change).then(function (ok) { draw(); return ok; });
  }
  function picture(url, words) {
    return el('img', { src: url, alt: words || '', loading: 'lazy', decoding: 'async', on: { error: function (e) { e.target.className = 'broken'; } } });
  }
  /** `label`: our words. */
  function uploadButton(id, label, types, take) {
    var file = el('input', { type: 'file', id: id, class: 'unseen', accept: types.join(','), on: { change: function () { var f = file.files && file.files[0]; file.value = ''; if (f) take(f); } } });
    return el('span', { class: 'upload' }, file, el('label', { class: 'btn', for: id }, ours(label)));
  }
  function uploadLogo(code, file) {
    var problem = fileProblem(file, 'logo');
    if (problem) { note('logo', 'bad', notSaved(problem)); return; }
    var before = logoUrl();
    save({
      line: 'logo', record: 'airport:' + code, airport: code, where: boardsAt(LOGO_BOARDS, code), busy: 'Uploading... Keep this page open.',
      send: function () { return { method: 'POST', path: '/api/airport-config/' + code + '/logo', raw: file, type: file.type }; },
      kept: function (a) { var l = plainObject(plainObject(a.config).logo); return !!l.url && l.url !== before; },
      // v24247 — the file goes into the library too, with the airport logos
      done: function (a) { takeConfig(code, a.config); if (plainObject(a.library).items) takeLibrary(a); },
      told: function (a) { return plainObject(a.item).id ? ['ok', function () { return savedLine(ours(boardsAt(LOGO_BOARDS, code))) + ' ' + say('It is in the library too, with the airport logos.'); }] : null; }
    });
  }
  function removeLogo(code) {
    question({
      title: later('Remove the logo of {airport}?', { airport: named(code) }), body: ['The boards go back to the airport code and its name.', 'The band at the top goes back to the airport\'s usual layout.'], yes: 'Remove the logo',
      run: function () { save(airportChange('logo', code, { logo: null }, boardsAt(LOGO_BOARDS, code), { words: later('Removed from {where}. {when}', { where: boardsAt(LOGO_BOARDS, code), when: later(SOON) }) })); }
    });
  }
  /** The logo kept as it is (its place and size in the band), with this picture. */
  function pickedLogo(code, item) {
    var change = airportChange('logo', code, {}, boardsAt(LOGO_BOARDS, code));
    change.send = function () {
      return readAirport(code).then(function (cfg) {
        var old = plainObject(cfg.logo), logo = {};
        // the file of an uploaded logo is not this one any more
        Object.keys(old).forEach(function (k) { if (k !== 'r2Key' && k !== 'uploadedAt') logo[k] = old[k]; });
        logo.url = item.url; logo.library_id = item.id;
        change.sent = logo;
        return { method: 'PUT', path: '/api/airport-config/' + code, body: { logo: logo } };
      });
    };
    change.kept = function (a) { return sameThing(plainObject(a.config).logo, change.sent); };
    return save(change);
  }
  function pickLogo(code) {
    var words = '', shown = 24;
    var panel = openPanel({
      title: later('Pick the logo of {airport}', { airport: named(code) }), wide: true, focus: 'logo-words',
      draw: function () {
        if (!ready(state.library)) return waiting(state.library, 'the library', function () { loadMedia(true); });
        var items = state.library.data.filter(function (i) { return i.type === 'image' && i.category === 'airport-logo' && pictureUrl(i.url) && fold(i.label).indexOf(fold(words)) !== -1; });
        return [
          searchField({ id: 'logo-words', placeholder: say('Find by name'), 'aria-label': say('Find a logo by name'), value: words }, function (t) { words = t; shown = 24; panel.draw(); }),
          items.length ? el('ul', { class: 'grid' }, items.slice(0, shown).map(function (i, n) {
            return el('li', {}, el('button', { type: 'button', class: 'tile-button', id: 'logo-' + n, on: { click: function () {
              closeAll();
              pickedLogo(code, i);
            } } }, el('span', { class: 'thumb' }, picture(i.url)), el('span', { class: 'thumb-name' }, tidy(i.label) || say('No name'))));
          })) : el('p', { class: 'quiet' }, say('No airport logo by that name in the library.')),
          items.length > shown ? el('div', { class: 'actions left' }, button(later('Show more ({n})', { n: items.length - shown }), { id: 'more-logos', on: { click: function () { shown += 24; panel.draw(); } } })) : null
        ];
      }
    });
  }

  /** The four ways an airport can be in trouble, as the server tells them. */
  function dockLists(d) {
    d = plainObject(d);
    var info = plainObject(d.autoInfo), codes = function (v) { return (Array.isArray(v) ? v : Object.keys(plainObject(v))).map(function (c) { return String(c).toUpperCase(); }).filter(function (c) { return /^[A-Z0-9]{3,4}$/.test(c); }); };
    var since = function (v) { var w = when(v); return { since: w ? ' ' + say('since {date}', { date: w }) : '' }; };
    return {
      staff: codes(d.docked).map(function (c) { return { code: c, words: say('Put here by staff.') }; }),
      itself: codes(d.auto).map(function (c) {
        var i = plainObject(info[c]);
        return { code: c, words: say(i.state === 'error' ? 'Its own flight list is down{since}. It comes back by itself when the list answers again.' : 'Its own flight list is refusing us{since}. It comes back by itself when the list answers again.', since(i.since)) };
      }),
      trouble: codes(d.watch).map(function (c) {
        var i = plainObject(plainObject(d.watch)[c]);
        // why it stays on the boards is the server's (SERVER_SAYS has the one there is)
        return { code: c, words: say(i.state === 'blocked' ? 'Its flight list is refusing us{since}.' : 'Its flight list is failing{since}.', since(i.since)) + ' ' + (i.noAuto ? say('It stays on the boards: {reason}.', { reason: serverReason(tidy(i.noAuto)) }) : say('If that goes on, it goes into dry dock by itself.')) };
      }),
      today: codes(d.partial).map(function (c) {
        var i = plainObject(plainObject(d.partial)[c]), side = Object.keys(plainObject(i.dirs)).filter(function (k) { return k === 'dep' || k === 'arr'; });
        return { code: c, words: say(side.length !== 1 ? 'Today\'s flights are fine. Tomorrow\'s are missing{since}.' : side[0] === 'dep' ? 'Today\'s flights are fine. Tomorrow\'s departures are missing{since}.' : 'Today\'s flights are fine. Tomorrow\'s arrivals are missing{since}.', since(i.since)) };
      })
    };
  }
  function isDocked(code) {
    var d = ready(state.dock) ? state.dock.data : {};
    return (Array.isArray(d.docked) && d.docked.indexOf(code) !== -1) || (Array.isArray(d.auto) && d.auto.indexOf(code) !== -1);
  }
  function dockCard() {
    var code = state.airport, box = state.dock;
    if (!ready(box)) return waiting(box, 'the dry dock', loadDock);
    var lists = dockLists(box.data), mine = lists.staff.some(function (x) { return x.code === code; }), byItself = lists.itself.some(function (x) { return x.code === code; });
    var group = function (title, list, act) {
      return list.length ? [el('h3', {}, say(title)), el('ul', { class: 'rows' }, list.map(function (x) {
        return el('li', {}, el('span', { class: 'row-words' }, el('b', {}, place(x.code)), el('span', {}, x.words)), act && isAdmin() ? act(x.code) : null);
      }))] : null;
    };
    return card('Dry dock', '', [
      el('p', { class: 'big-line' }, say(mine ? '{airport} is in dry dock.' : byItself ? '{airport} is off the air by itself: its flight list does not answer.' : '{airport} is in service.', { airport: place(code) })),
      // a Manager of this airport changes its name and logo above, not this
      !isAdmin() && canChange(code) ? el('p', { class: 'hint' }, say('Only an Admin can put an airport in dry dock or take it out.')) : null,
      isAdmin() ? el('div', { class: 'actions left' }, mine
        ? button(later('Take {airport} out of dry dock', { airport: named(code) }), { id: 'undock', on: { click: function () { dock(code, false); } } }, 'primary')
        : button(later('Put {airport} in dry dock', { airport: named(code) }), { id: 'dock', on: { click: function () {
          question({
            title: later('Put {airport} in dry dock?', { airport: named(code) }), yes: 'Put it in dry dock',
            body: [later('It leaves the airport lists and the tours. The TVs in the Screens list at {airport} show other airports instead.', { airport: placed(code) }), 'Its boards still open from their own address.', 'You can take it out again here.'],
            run: function () { dock(code, true); }
          });
        } } }, 'quiet-danger')) : null,
      line('dock'),
      group('In dry dock', lists.staff, function (c) { return c === code ? null : button('Take out', { id: 'undock-' + c, 'aria-label': say('Take {airport} out of dry dock', { airport: place(c) }), on: { click: function () { dock(c, false); } } }); }),
      group('Off the air by itself', lists.itself),
      group('Flight list in trouble, still on the boards', lists.trouble),
      group('Tomorrow\'s flights missing', lists.today),
      lists.staff.length + lists.itself.length + lists.trouble.length + lists.today.length ? null : el('p', { class: 'quiet' }, say('Every airport is in service.'))
    ]);
  }
  function dock(code, into) {
    save({
      line: 'dock', record: 'dry-dock',
      words: later(into ? '{airport} is in dry dock. {when}' : '{airport} is out of dry dock. {when}', { airport: placed(code), when: later(SOON) }),
      // One list, replaced whole: read it now, change one airport, send it.
      send: function () {
        return read('/api/dry-dock').then(function (d) {
          if (!Array.isArray(d.docked)) throw new Trouble(500);
          var next = d.docked.filter(function (c) { return c !== code; });
          if (into) next.push(code);
          return { method: 'PUT', path: '/api/dry-dock', body: { docked: next } };
        });
      },
      kept: function (a) { var l = plainObject(a.config).docked; return Array.isArray(l) && (l.indexOf(code) !== -1) === into; },
      done: function (a) {
        var d = {}, was = ready(state.dock) ? state.dock.data : {};
        Object.keys(was).forEach(function (k) { d[k] = was[k]; });
        d.docked = a.config.docked;
        state.dock = fresher(d);
      }
    });
  }

  // ── SCREENS ───────────────────────────────────────────────────────────────
  function screensView() {
    var top = heading('Screens', 'A TV that is not in the list shows whatever address was opened on it.', screensAllowed(), true);
    if (!screensAllowed()) return [top];
    if (!ready(state.screens)) return [top, waiting(state.screens, 'the list of screens', loadScreens)];
    // A Manager is sent the screens of their own airports only (the server).
    var all = Object.keys(state.screens.data).filter(function (c) { return SCREEN_CODE.test(c); }).map(function (c) {
      var s = plainObject(state.screens.data[c]);
      // name is what a save sends again; called is what is written on the page
      return { code: c, name: tidy(s.name) || 'No name', called: tidy(s.name) || later('No name'), airport: String(s.airport || ''), board: String(s.board || ''), gate: String(s.gate || ''), at: s.updatedAt,
        belt: String(s.belt || ''), choices: screenChoices(s.choices, String(s.board || '')), design: String(s.design || ''), stored: s };
    }).sort(function (a, b) { return a.airport.localeCompare(b.airport) || a.name.localeCompare(b.name, 'en', { numeric: true }); });
    var here = all.filter(function (s) { return s.airport === state.airport; }), away = all.filter(function (s) { return s.airport !== state.airport; });
    var addOne = canHere() ? button('Add a screen', { id: 'add-screen', on: { click: function () { screenPanel(null); } } }, 'primary') : null;
    return [top, el('div', { class: 'cards single' },
      line('screens'),
      el('section', { class: 'card', 'aria-label': say('Screens at this airport') },
        el('div', { class: 'between' }, el('h2', {}, say('At {airport}', { airport: place(state.airport) })), addOne),
        !canHere() ? el('p', { class: 'quiet' }, say('You are not a Manager of {airport}. Your screens are below.', { airport: place(state.airport) })) :
        here.length ? screenRows(here) : el('div', { class: 'empty' },
          el('p', {}, el('b', {}, all.length ? say('No screens at {airport} yet.', { airport: place(state.airport) }) : say('No screens yet.'))),
          el('ol', {},
            el('li', {}, sayWith('On the TV, open {address}.', { address: el('b', {}, 'fids.orionconnected.com/screen') })),
            el('li', {}, say('The TV shows a code of six letters and numbers.')),
            el('li', {}, say('Here, press Add a screen and type the code.'))))),
      away.length ? el('section', { class: 'card', 'aria-label': say('Screens at other airports') }, el('h2', {}, isAdmin() ? say('At other airports') : say('At your other airports')), screenRows(away)) : null)];
  }
  function showsWords(s) {
    var board = say(labelOf(SCREEN_BOARDS, s.board) || 'A board this page does not know');
    if (s.board === 'bids' && s.belt) return say('Baggage, belt {belt}', { belt: s.belt });
    return s.board === 'gids' ? (s.gate ? say('Gate {gate}', { gate: s.gate }) : say('A gate the TV picks by itself')) : board;
  }
  function screenRows(list) {
    return el('ul', { class: 'rows screens' }, list.map(function (s) {
      var own = choicesWords(s.choices, s.board), may = canChange(s.airport);
      // a TV that plays a design: its name, from the designs of its airport
      if (s.design && !state.designs[s.airport]) loadDesigns(s.airport);
      return el('li', {}, el('span', { class: 'tile' }, icon('screens')),
        el('span', { class: 'row-words' }, el('b', {}, spoken(s.called)),
          el('span', {}, say(s.airport === state.airport ? '{shows}. Code {code}.' : '{shows}, {airport}. Code {code}.', { shows: showsWords(s), airport: place(s.airport), code: s.code })),
          own ? el('span', { id: 'own-' + s.code }, own) : null,
          s.design ? el('span', { id: 'design-' + s.code }, say('Plays the design {design}.', { design: designName(s.airport, s.design) })) : null,
          isDocked(s.airport) ? el('span', { class: 'warn-words' }, say('{airport} is in dry dock, so this TV shows other airports.', { airport: place(s.airport) })) : null),
        el('span', { class: 'actions' },
          button(may ? 'Change' : 'See', { id: 'change-' + s.code, 'aria-label': say(may ? 'Change {name}' : 'See {name}', { name: s.called }), on: { click: function () { screenPanel(s); } } }),
          may ? button('Remove', { id: 'remove-' + s.code, 'aria-label': say('Remove {name}', { name: s.called }), on: { click: function () { removeScreen(s); } } }, 'quiet-danger') : null));
    }));
  }

  // ── WHAT ONE TV DOES (v24231, one window since v24285) ────────────────────
  // Its name, airport, kind and gate or belt, and what only that TV does
  // differently: languages, departures or arrivals, which flights, how it
  // stands, a Studio design, the gate blocks and the background. All of it in
  // the one Change window, saved together on its line in the list (the server
  // checks every value: screenChoicesOf, fids-proxy.js). The TV takes it
  // within 2 minutes, and an address typed with ?langs=, ?mode=, ?rot=,
  // ?terminal=, ?airline= or ?region= still decides on that page.
  /** The choices a screen has, as the page works with them. A bag row size on
   *  a line is not read: the page offers none, and a save from here leaves it
   *  out. v24285 — airline scenes, which drew a plain dark background at an
   *  empty gate, are read as the city photo, as the TV reads them
   *  (fidsScreenChoices, host-airport.js). */
  function screenChoices(raw, board) {
    var c = plainObject(raw), out = { langs: [], view: '', turned: '', blocks: { aircraft: true, media: true, map: true }, order: usualOrder(), ordered: false, bg: '', pics: [], flights: { kind: '', value: '' } };
    if (board !== 'traffic' && Array.isArray(c.langs)) c.langs.forEach(function (l) { if (labelOf(SCREEN_LANGS, l) && out.langs.indexOf(l) === -1 && out.langs.length < 2) out.langs.push(l); });
    if (board === 'fids' && labelOf(SCREEN_VIEWS, c.view)) out.view = c.view;
    if (labelOf(SCREEN_TURNS, c.turned)) out.turned = c.turned;
    if (board === 'gids' && c.blocks && typeof c.blocks === 'object') {
      SCREEN_BLOCKS.forEach(function (b) { out.blocks[b.value] = c.blocks[b.value] !== false; });
      if (Array.isArray(c.blocks.order) && c.blocks.order.length) { out.order = blockOrder(c.blocks.order); out.ordered = true; }
    }
    var bg = plainObject(c.bg);
    if (board === 'gids' && bg.mode === 'airline') out.bg = 'photo';
    else if (board === 'gids' && bg.mode && labelOf(SCREEN_BGS, bg.mode)) {
      out.bg = bg.mode;
      if (bg.mode === 'custom' && Array.isArray(bg.pics)) bg.pics.forEach(function (id) { if (typeof id === 'string' && id && out.pics.indexOf(id) === -1) out.pics.push(id); });
    }
    var f = plainObject(c.flights);
    if (board === 'fids') {
      if (typeof f.terminal === 'string' && f.terminal) out.flights = { kind: 'terminal', value: f.terminal };
      else if (typeof f.airline === 'string' && f.airline) out.flights = { kind: 'airline', value: f.airline };
      else if (labelOf(SCREEN_REGIONS, f.region)) out.flights = { kind: 'region', value: f.region };
    }
    return out;
  }
  /** The usual order of the gate blocks, from the left of the screen. */
  function usualOrder() { return SCREEN_BLOCKS.map(function (b) { return b.value; }); }
  /** An order as the boards read it: known blocks, each once, the rest after. */
  function blockOrder(list) {
    var o = [];
    list.forEach(function (k) { if (labelOf(SCREEN_BLOCKS, k) && o.indexOf(k) === -1) o.push(k); });
    usualOrder().forEach(function (k) { if (o.indexOf(k) === -1) o.push(k); });
    return o;
  }
  /** A terminal or an airline as the server keeps it (screenChoicesOf). */
  function flightsValue(f) {
    var v = tidy(f.value).toUpperCase();
    if (f.kind === 'terminal' && /^T[A-Z0-9]/.test(v)) v = v.slice(1);
    return f.kind === 'region' ? f.value : v;
  }
  /** What is sent: only what differs from the usual (the server keeps no
   *  more). v24246 — an order of its own is sent even when it is the usual
   *  one: it puts the TV on that order, over one kept in the browser on it. */
  function choicesBody(c, board) {
    var out = {};
    if (board !== 'traffic' && c.langs.length) out.langs = c.langs.slice(0, 2);
    if (board === 'fids' && c.view) out.view = c.view;
    if (c.turned) out.turned = c.turned;
    var ordered = board === 'gids' && !!c.ordered;
    if (board === 'gids' && (ordered || SCREEN_BLOCKS.some(function (b) { return !c.blocks[b.value]; }))) {
      out.blocks = {};
      SCREEN_BLOCKS.forEach(function (b) { out.blocks[b.value] = !!c.blocks[b.value]; });
      if (ordered) out.blocks.order = c.order.slice();
    }
    if (board === 'gids' && c.bg) out.bg = c.bg === 'custom' ? { mode: 'custom', pics: c.pics.slice() } : { mode: c.bg };
    if (board === 'fids' && c.flights.kind && flightsValue(c.flights)) { out.flights = {}; out.flights[c.flights.kind] = flightsValue(c.flights); }
    return Object.keys(out).length ? out : null;
  }
  /** The choices of a TV in a line of words, or '' when it has none. */
  function choicesWords(c, board) {
    var said = [], block = function (k) { return small(sayLabel(SCREEN_BLOCKS, k)); };
    // a language keeps its capital in an English sentence, and has none in a French one
    var tongue = function (l) { var w = sayLabel(SCREEN_LANGS, l); return pageLang === 'fr' ? small(w) : w; };
    if (c.langs.length) said.push(c.langs.length === 1 ? say('In {language} only', { language: tongue(c.langs[0]) }) : say('In {first} and {second}', { first: tongue(c.langs[0]), second: tongue(c.langs[1]) }));
    if (board === 'fids' && c.view) said.push(sayLabel(SCREEN_VIEWS, c.view));
    if (board === 'fids' && c.flights.kind === 'terminal') said.push(say('Terminal {terminal} only', { terminal: c.flights.value }));
    if (board === 'fids' && c.flights.kind === 'airline') said.push(say('{airline} only', { airline: airlineName(c.flights.value) }));
    if (board === 'fids' && c.flights.kind === 'region') said.push(sayLabel(SCREEN_REGIONS, c.flights.value));
    if (c.turned) said.push(sayLabel(SCREEN_TURNS, c.turned));
    if (board === 'gids') {
      var off = SCREEN_BLOCKS.filter(function (b) { return !c.blocks[b.value]; }).map(function (b) { return block(b.value); });
      if (off.length) said.push(say('Without the {blocks}', { blocks: off.reduce(function (one, other) { return say('{one} or the {other}', { one: one, other: other }); }) }));
      var shown = c.order.filter(function (k) { return c.blocks[k]; });
      if (c.ordered && shown.length > 1) said.push(say('From the left: {blocks}', { blocks: shown.map(block).reduce(function (one, other) { return say('{one}, then {other}', { one: one, other: other }); }) }));
      if (c.bg === 'custom') said.push(count(c.pics.length, 'Background: {n} picture from the library', 'Background: {n} pictures from the library'));
      else if (c.bg) said.push(say('Background: {what}', { what: small(sayLabel(SCREEN_BGS, c.bg)) }));
    }
    return said.length ? say('Own choices: {choices}.', { choices: said.join('. ') }) : '';
  }
  /** What is wrong with a TV's choices in our words, or ''. */
  function choicesProblem(c, belt, board, turning) {
    if (c.langs.length > 1 && c.langs[0] === c.langs[1]) return 'Pick two different languages, or one.';
    if (turning && !c.turned) return 'Pick how the TV is turned.';
    if (board === 'fids' && c.flights.kind === 'terminal' && !/^[A-Z0-9]{1,3}$/.test(flightsValue(c.flights))) return 'A terminal looks like 1, 3 or B.';
    if (board === 'fids' && c.flights.kind === 'airline' && !/^[A-Z0-9]{2,3}$/.test(flightsValue(c.flights))) return 'Pick an airline.';
    if (board === 'gids' && !SCREEN_BLOCKS.some(function (b) { return c.blocks[b.value]; })) return 'Keep at least one block on: a gate screen needs something to show.';
    if (board === 'gids' && c.bg === 'custom' && !c.pics.length) return 'Add at least one picture from the library, or pick another background.';
    if (board === 'gids' && c.bg === 'custom' && c.pics.length > SCREEN_BG_PICS_MAX) return later('A background takes at most {n} pictures.', { n: SCREEN_BG_PICS_MAX });
    if (board === 'bids' && belt && !BELT.test(belt)) return 'A belt looks like 2, 4A or 1-4.';
    return '';
  }
  // ── A GATE TV: ITS BLOCKS IN ORDER, AND ITS BACKGROUND (v24246) ──────────
  /** The gate blocks of a TV, from the left of the screen: on or off, Up and Down. */
  function blocksChoice(f, c, may, keep) {
    var code = f.code || 'new';
    var move = function (k, step) {
      var at = c.order.indexOf(k), to = at + step;
      if (at < 0 || to < 0 || to >= c.order.length) return;
      c.order.splice(at, 1); c.order.splice(to, 0, k); c.ordered = true; keep();
    };
    return el('div', { class: 'ask' }, el('span', { class: 'over' }, say('Gate screen blocks')),
      el('p', { class: 'hint' }, say('Top of the list = left of the screen.')),
      c.ordered ? null : el('p', { class: 'hint', id: 'block-order-tv-' + code }, say('This TV may have its own order. Move a block to set it here.')),
      el('ul', { class: 'rows order' }, c.order.map(function (k, n) {
        var label = sayLabel(SCREEN_BLOCKS, k), id = 'block-' + k + '-' + code;
        return el('li', {},
          el('span', { class: 'ticks one' }, el('label', { for: id }, el('input', { type: 'checkbox', id: id, checked: !!c.blocks[k], disabled: !may,
            on: { change: function (e) { c.blocks[k] = !!e.target.checked; keep(); } } }), el('span', {}, el('b', {}, label)))),
          may ? el('span', { class: 'actions' },
            n > 0 ? button('Up', { id: 'block-up-' + k + '-' + code, 'aria-label': say('Move {block} up, to the left', { block: small(label) }), on: { click: function () { move(k, -1); } } }) : null,
            n < c.order.length - 1 ? button('Down', { id: 'block-down-' + k + '-' + code, 'aria-label': say('Move {block} down, to the right', { block: small(label) }), on: { click: function () { move(k, 1); } } }) : null) : null);
      })));
  }
  /** The background of a gate TV, and the pictures of a custom one. A pick
   *  shows alone, with Other choices to bring the rest back. */
  function backgroundChoice(f, c, may, keep, called) {
    var code = f.code || 'new', open = !c.bg || f.bgOpen;
    var kids = [el('span', { class: 'over' }, say('Background')),
      el('p', { class: 'hint' }, say('Shown when no flight is at the gate.')),
      open ? choice({ id: 'bg-' + code, label: later('Background of {name}', { name: called }), options: SCREEN_BGS, value: c.bg, disabled: !may, pick: function (v) { c.bg = v; f.bgOpen = false; keep(); } })
        : el('div', { class: 'together' }, el('b', { id: 'bg-picked-' + code }, sayLabel(SCREEN_BGS, c.bg)),
          may ? button('Other choices', { id: 'bg-other-' + code, on: { click: function () { f.bgOpen = true; keep(); } } }) : null)];
    if (c.bg === 'custom') {
      var lib = state.library;
      if (!ready(lib) && !(lib && (lib.loading || lib.failed))) loadMedia();
      var move = function (n, step) { var to = n + step; if (to < 0 || to >= c.pics.length) return; var id = c.pics.splice(n, 1)[0]; c.pics.splice(to, 0, id); keep(); };
      kids.push(ready(lib) ? null : lib && lib.failed
          ? el('p', { class: 'line bad', id: 'bgpic-library-' + code }, el('span', { class: 'mark' }, icon('warn')), el('span', {}, say('The library could not be read, so the pictures cannot be shown.'), ' '),
              button('Try again', { id: 'bgpic-again-' + code, on: { click: function () { loadMedia(true); draw(); } } }))
          : el('p', { class: 'quiet', id: 'bgpic-library-' + code }, say('Reading the library...')),
        c.pics.length ? el('ul', { class: 'rows pics' }, c.pics.map(function (id, n) {
          var i = itemById(id), name = i ? itemName(i) : say('the picture');
          return el('li', {}, i ? thumb(i) : null,
            el('span', { class: 'row-words' }, el('b', {}, i ? itemName(i) : say(ready(state.library) ? 'Not in the library any more' : 'A picture of the library')),
              el('span', {}, i ? say('Picture {n} of {all}.', { n: n + 1, all: c.pics.length }) : say(ready(state.library) ? 'It is left out when the choices are saved.' : 'Reading the library...'))),
            may ? el('span', { class: 'actions' },
              n > 0 ? button('Up', { id: 'bgpic-up-' + n + '-' + code, 'aria-label': say('Move {name} up', { name: name }), on: { click: function () { move(n, -1); } } }) : null,
              n < c.pics.length - 1 ? button('Down', { id: 'bgpic-down-' + n + '-' + code, 'aria-label': say('Move {name} down', { name: name }), on: { click: function () { move(n, 1); } } }) : null,
              button('Take off', { id: 'bgpic-off-' + n + '-' + code, 'aria-label': say('Take {name} off the background', { name: name }), on: { click: function () { c.pics.splice(n, 1); keep(); } } }, 'quiet-danger')) : null);
        })) : el('p', { class: 'quiet' }, say('No pictures yet.')),
        el('p', { class: 'hint' }, say('They take turns, in this order. Up to {n}.', { n: SCREEN_BG_PICS_MAX })),
        may && c.pics.length < SCREEN_BG_PICS_MAX ? el('div', { class: 'actions left' }, button('Add a picture', { id: 'bgpic-add-' + code, on: { click: function () { pickBackground(called, c, keep); } } })) : null);
    }
    return el('div', { class: 'ask' }, kids);
  }
  /** Pick a picture of the library for the background of a gate TV. */
  function pickBackground(called, c, keep) {
    var words = '', shown = 24;
    var panel = openPanel({
      title: later('Add a picture behind {name}', { name: called }), wide: true, focus: 'bgpick-words',
      draw: function () {
        if (!ready(state.library)) return waiting(state.library, 'the library', function () { loadMedia(true); });
        var items = state.library.data.filter(function (i) { return i.type === 'image' && pictureUrl(i.url) && c.pics.indexOf(i.id) === -1 && fold(i.label).indexOf(fold(words)) !== -1; });
        // the pictures kept as backgrounds first, then the rest (ads and logos
        // carry words or a mark, so they come last), each in library order
        items = items.filter(function (i) { return i.category === 'background'; }).concat(items.filter(function (i) { return i.category !== 'background'; }));
        return [
          searchField({ id: 'bgpick-words', placeholder: say('Find by name'), 'aria-label': say('Find a picture by name'), value: words }, function (t) { words = t; shown = 24; panel.draw(); }),
          items.length ? el('ul', { class: 'grid' }, items.slice(0, shown).map(function (i, n) {
            return el('li', {}, el('button', { type: 'button', class: 'tile-button', id: 'bgpick-' + n, on: { click: function () {
              panel.close();
              if (c.pics.indexOf(i.id) === -1 && c.pics.length < SCREEN_BG_PICS_MAX) c.pics.push(i.id);
              keep();
            } } }, el('span', { class: 'thumb' }, picture(i.url)), el('span', { class: 'thumb-name' }, itemName(i)),
              el('span', { class: 'thumb-words' }, say(labelOf(MEDIA_KINDS, i.category || 'ads') || 'Picture'))));
          })) : el('p', { class: 'quiet' }, say(words ? 'No picture by that name in the library.' : isAdmin() ? 'No other picture in the library. Add one in Media.' : 'No other picture in the library. An Admin adds pictures in Media.')),
          items.length > shown ? el('div', { class: 'actions left' }, button(later('Show more ({n})', { n: items.length - shown }), { id: 'more-bgpicks', on: { click: function () { shown += 24; panel.draw(); } } })) : null
        ];
      }
    });
  }
  // ── A STUDIO DESIGN ON A TV (v24237) ──────────────────────────────────────
  // A TV can play a design made and published in the Display Studio
  // instead of its normal board: one of the published designs of its airport
  // made for its kind of screen. Cleared, it goes back to its normal board.
  // v24283 — which is the board of the airport, as the website shows it: its
  // usual board, or the design put on it in the Studio (boardDesigns), so the
  // choice is called Board of the airport.
  /** The name of a design of an airport, as the list of designs has it. */
  function designName(code, id) {
    var list = ready(state.designs[code]) ? state.designs[code].data : {};
    var d = plainObject(list[id]);
    return d.name ? say('"{name}"', { name: d.name }) : '(' + id + ')';
  }
  /** v24278 — the line a TV had before a design of another kind took it (the
   *  server keeps it as `before`): its normal board, or null. */
  function lineBefore(s) {
    var b = plainObject(plainObject(s && s.stored).before);
    return labelOf(SCREEN_BOARDS, b.board) ? { board: b.board, gate: String(b.gate || ''), belt: String(b.belt || ''), choices: b.choices || null } : null;
  }
  /** The Design choice of a TV: Board of the airport, or a published design
   *  that fits. Shown only when there is one to pick, when the TV plays one,
   *  or when the designs could not be read; a check-in TV says how to get one. */
  function designChoice(f, s, may, keep, called) {
    if (!labelOf(SCREEN_BOARDS, f.board) || f.board === 'traffic') return null;
    var id = 'design-of-' + (f.code || 'new'), box = state.designs[f.airport], kept = s && s.airport === f.airport && s.board === f.board ? s.design : '';
    if (!box) loadDesigns(f.airport);
    if (!ready(box)) {
      return box && box.failed ? el('div', { class: 'ask' }, el('span', { class: 'over' }, say('Design')),
        el('p', { class: 'hint' }, say('The Studio designs of {airport} could not be read. This TV keeps the design it has.', { airport: place(f.airport) }))) : null;
    }
    var list = plainObject(box.data);
    // v24278 — a check-in TV has no board of its own without a design
    var before = kept ? lineBefore(s) : null, desk = f.board === 'checkin' && !before;
    var usual = desk ? say('No design (the departures board)') : before ? say('Board of the airport ({shows})', { shows: showsWords(before) }) : say('Board of the airport');
    var options = [{ value: '', label: usual }];   // said already: the names of designs are among them
    Object.keys(list).forEach(function (k) {
      var d = plainObject(list[k]), live = plainObject(d.published);
      if (d.family === f.board && live.version) options.push({ value: k, label: say('{name} (version {n})', { name: String(d.name || k), n: live.version }) });
    });
    if (f.design && !options.some(function (o) { return o.value === f.design; })) options.push({ value: f.design, label: say('A design that is not published any more') });
    if (options.length < 2) return desk ? el('div', { class: 'ask' }, el('span', { class: 'over' }, say('Design')), el('p', { class: 'hint', id: id }, say('Make a check-in design first.'))) : null;
    var pick = el('select', { id: id, class: 'field', disabled: !may, 'aria-label': say('Design of {name}', { name: called }), on: { change: function (e) { f.design = e.target.value; keep(); } } },
      options.map(function (o) { return el('option', { value: o.value }, o.label); }));
    pick.value = f.design || '';
    return el('div', { class: 'ask' }, el('label', { for: id }, say('Design')), pick,
      desk ? el('p', { class: 'hint' }, say('With none, it shows the departures of {airport}.', { airport: place(f.airport) })) : null);
  }
  /** What does not fit a kind of TV is dropped when the kind changes. */
  function fitChoices(f) {
    var c = f.choices;
    if (f.board !== 'gids') f.gate = '';
    if (f.board !== 'bids') f.belt = '';
    if (f.board === 'traffic') c.langs = [];
    if (f.board !== 'fids') { c.view = ''; c.flights = { kind: '', value: '' }; }
    if (f.board !== 'gids') { c.blocks = { aircraft: true, media: true, map: true }; c.order = usualOrder(); c.ordered = false; c.bg = ''; c.pics = []; }
  }
  /** The kinds a TV at this airport can be: Air traffic only where there is one. */
  function boardsFor(code, now) {
    return SCREEN_BOARDS.filter(function (b) { return b.value !== 'traffic' || TRAFFIC_AIRPORTS[code] || now === 'traffic'; });
  }
  /** What is wrong with a screen's form in our words, or ''. */
  function screenProblem(f, taken) {
    if (!SCREEN_CODE.test(f.code)) return 'The code is the six letters and numbers on the TV. It never has I, O, 0 or 1.';
    if (taken) return later('That TV is in the list already, as "{name}". Use Change beside it.', { name: taken });
    if (!f.name) return 'Give the screen a name, like Gate 4 or Arrivals hall.';
    if (!airportName(f.airport)) return 'Pick an airport.';
    if (!canChange(f.airport)) return later('You are not a Manager of {airport}. Pick one of your airports.', { airport: placed(f.airport) });
    if (!labelOf(SCREEN_BOARDS, f.board)) return 'Pick what it shows.';
    if (f.board === 'gids' && f.gate && !GATE.test(f.gate)) return 'A gate looks like 4, A4, C77 or 12B.';
    return '';
  }
  /** The one window of a TV: everything it does, with one Save. */
  function screenPanel(s) {
    // (a TV kept with no name has an empty field: s.name is then words for the server)
    var f = {
      code: s ? s.code : '', name: s ? tidy(s.stored.name) : '', airport: s ? s.airport : state.airport, board: s ? s.board : 'fids', gate: s ? s.gate : '',
      belt: s ? s.belt : '', design: s ? s.design : '', choices: s ? JSON.parse(JSON.stringify(s.choices)) : screenChoices(null, 'fids'),
      turning: !!(s && s.choices.turned), bgOpen: false
    };
    var may = s ? canChange(s.airport) : true;
    var first = JSON.stringify(f);
    var called = s ? s.called : later('the new screen');
    state.lines.screen = null;
    var keep = function () { note('screen', '', ''); panel.draw(); };
    var text = function (id, label, key, hint, props, after) {
      var p = { type: 'text', id: id, class: 'field', value: f[key], autocomplete: 'off', spellcheck: 'false', disabled: !may,
        on: { input: function (e) { f[key] = e.target.value; if (after) after(); }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); press(); } } } };
      Object.keys(props || {}).forEach(function (k) { p[k] = props[k]; });
      return el('div', { class: 'ask' }, el('label', { for: id }, label), el('input', p), hint ? el('p', { class: 'hint' }, hint) : null);
    };
    var list = function (id, label, spokenAs, value, options, pick) {
      var box = el('select', { id: id, class: 'field', disabled: !may, 'aria-label': spokenAs, on: { change: function (e) { pick(e.target.value); } } },
        options.map(function (o) { return el('option', { value: o.value }, o.said ? o.label : say(o.label)); }));
      box.value = value;
      return el('div', { class: 'ask' }, el('label', { for: id }, label), box);
    };
    var press = function () {
      var send = { code: tidy(f.code).toUpperCase(), name: tidy(f.name).slice(0, 48), airport: f.airport, board: f.board, gate: f.board === 'gids' ? tidy(f.gate).toUpperCase() : '' };
      // a TV kept with no name, and still none typed, is sent with the name it always was
      if (s && !send.name && !tidy(s.stored.name)) send.name = s.name;
      var other = !s && state.screens.data[send.code];
      var problem = screenProblem(send, other ? tidy(other.name) || send.code : '');
      var belt = f.board === 'bids' ? tidy(f.belt).toUpperCase() : '';
      // v24246 — a picture taken out of the library since is left out (the
      // server takes pictures of the library only)
      var c = JSON.parse(JSON.stringify(f.choices));
      if (!f.turning) c.turned = '';
      if (f.board === 'gids' && c.bg === 'custom' && ready(state.library)) c.pics = c.pics.filter(function (id) { return !!itemById(id); });
      problem = problem || choicesProblem(c, belt, f.board, f.turning);
      if (problem) { note('screen', 'bad', problem); return; }
      var body = { name: send.name, airport: send.airport, board: send.board, gate: send.gate, belt: belt, choices: choicesBody(c, f.board) };
      // a new TV with no belt and no choices sends neither, as before
      if (!s && !belt) delete body.belt;
      if (!s && body.choices === null) delete body.choices;
      // v24237 — the design goes only when it changed: left out, the TV keeps it
      var was = s && s.airport === f.airport && s.board === f.board ? s.design : '';
      var design = f.design || '';
      if (design !== was || (s && s.design && !was)) body.design = design || null;
      // v24278 — off a TV that was something else before it: that board again.
      // Its belt and its choices are left out: the server puts them back with it
      var before = s && s.design && was && !design ? lineBefore(s) : null, choices = before ? before.choices : body.choices;
      if (before) { body.board = before.board; body.gate = before.gate; belt = before.belt; delete body.belt; delete body.choices; }
      save({
        line: 'screen', record: 'screens', airport: send.airport, what: later('Screen {name} ({code})', { name: send.name, code: send.code }), where: later('screen {name} ({code})', { name: send.name, code: send.code }), when: 'The TV changes within 2 minutes.',
        // the server keeps a TV that another airport has where it is
        why: function (a) { return a.status === 403 && !isAdmin() && canChange(send.airport) ? 'Not saved: that TV is a screen of another airport, so it is not yours to change. An Admin can move it.' : ''; },
        send: function () { return { method: 'PUT', path: '/api/screens/' + send.code, body: body }; },
        kept: function (a) {
          var k = plainObject(a.screen);
          return k.board === body.board && k.name === body.name && k.airport === body.airport && String(k.gate || '') === body.gate && String(k.belt || '') === belt
            && sameThing(k.choices || null, choices || null) && String(k.design || '') === (body.design === undefined ? String(k.design || '') : design);
        },
        done: function (a) { state.screens.data[send.code] = a.screen; state.screens = fresher(state.screens.data); },
        after: function () {
          state.lines.screens = state.lines.screen; state.lines.screen = null;
          panel.close();
        }
      });
    };
    var panel = openPanel({
      title: s ? later(may ? 'Change {name}' : 'See {name}', { name: s.called }) : 'Add a screen', focus: s ? 'screen-name' : 'screen-code', wide: true,
      typed: function () { return may && JSON.stringify(f) !== first; },
      draw: function () {
        var c = f.choices, main = c.langs[0] || '', second = c.langs[1] || '', code = f.code || 'new';
        if (f.design && f.airport !== (s && s.airport)) f.design = '';
        return [
          may ? null : el('p', { class: 'notice' }, say('Look only. An Admin or a Manager of this airport can change this.')),
          s ? el('p', { class: 'quiet' }, say('Code {code}', { code: s.code })) : text('screen-code', say('Code on the TV'), 'code', say('Open {address} on the TV to see it.', { address: 'fids.orionconnected.com/screen' }), { maxlength: '6', class: 'field code-big', autocapitalize: 'characters' }),
          text('screen-name', say('Name'), 'name', say('For you, so you know which TV it is.'), { maxlength: '48', placeholder: say('Gate {gate}', { gate: '4' }) }),
          el('div', { class: 'ask' }, el('label', { for: 'screen-airport' }, say('Airport')),
            finder({ id: 'screen-airport', label: 'Airport of this screen', hint: 'Type a name or code', shown: place(f.airport), disabled: !may, options: airportChoices(canChange), none: 'None of your airports by that name or code.',
              pick: function (a) {
                if (a === f.airport) return;
                // the designs are the ones of the new airport; a kind it does not have goes
                f.airport = a; f.design = ''; loadDesigns(a);
                if (f.board === 'traffic' && !TRAFFIC_AIRPORTS[a]) { f.board = 'fids'; fitChoices(f); }
                keep();
              } })),
          el('div', { class: 'ask' }, el('span', { class: 'over' }, say('What it shows')),
            choice({ id: 'screen-board', label: 'What it shows', options: boardsFor(f.airport, s && s.board), value: f.board, disabled: !may, pick: function (v) { f.board = v; f.design = ''; fitChoices(f); keep(); } })),
          f.board === 'gids' ? text('screen-gate', say('Gate'), 'gate', say('Like 4, A4, C77 or 12B. Left empty, the TV picks a gate by itself.'), { maxlength: '5' }) : null,
          f.board === 'bids' ? text('belt-' + code, say('Belt'), 'belt', say('Like 2, 4A or 1-4. Left empty, the TV picks one by itself.'), { maxlength: '7', class: 'field short' }) : null,
          designChoice(f, s, may, keep, called),
          f.board === 'traffic' ? null : el('div', { class: 'pair' },
            list('langs-main-' + code, say('Main language'), say('Main language of {name}', { name: called }), main, [{ value: '', label: 'As the airport' }].concat(SCREEN_LANGS), function (v) {
              c.langs = v ? [v].concat(second && second !== v ? [second] : []) : []; keep();
            }),
            // a second language once there is a main one
            main ? list('langs-second-' + code, say('Second language'), say('Second language of {name}', { name: called }), second, [{ value: '', label: 'None' }].concat(SCREEN_LANGS.filter(function (l) { return l.value !== main; })), function (v) {
              c.langs = v ? [main, v] : [main]; keep();
            }) : null),
          f.board === 'fids' ? el('div', { class: 'ask' }, el('span', { class: 'over' }, say('Departures or arrivals')),
            choice({ id: 'view-' + code, label: later('What {name} shows', { name: called }), options: SCREEN_VIEWS, value: c.view, disabled: !may, pick: function (v) { c.view = v; keep(); } })) : null,
          f.board === 'fids' ? flightsChoice(f, c, may, keep, list) : null,
          el('div', { class: 'ask' },
            el('div', { class: 'ticks one' }, el('label', { for: 'turned-' + code }, el('input', { type: 'checkbox', id: 'turned-' + code, checked: f.turning, disabled: !may,
              on: { change: function (e) { f.turning = !!e.target.checked; if (!f.turning) c.turned = ''; keep(); } } }), el('span', {}, el('b', {}, say('TV hung on its side?'))))),
            f.turning ? choice({ id: 'turn-' + code, label: later('How {name} stands', { name: called }), options: SCREEN_TURNS, value: c.turned, disabled: !may, stack: true, pick: function (v) { c.turned = v; keep(); } }) : null,
            f.turning ? el('p', { class: 'hint' }, say('Upright when the TV turns its own picture. If not, the turn that shows the board the right way up.')) : null),
          f.board === 'gids' ? blocksChoice(f, c, may, keep) : null,
          f.board === 'gids' ? backgroundChoice(f, c, may, keep, called) : null,
          line('screen'),
          el('div', { class: 'actions foot' }, button(may ? 'Cancel' : 'Close', { id: 'cancel-screen', on: { click: function () { panel.dismiss(); } } }), may ? button('Save', { id: 'save-screen', on: { click: press } }, 'primary') : null)
        ];
      }
    });
  }
  /** Which flights a departures and arrivals TV shows (v24285): all of them,
   *  one terminal, one airline or one kind, as the Show only of the board. */
  function flightsChoice(f, c, may, keep, list) {
    var code = f.code || 'new', fl = c.flights;
    return el('div', { class: 'ask' },
      list('flights-' + code, say('Which flights'), say('Which flights'), fl.kind, SCREEN_FLIGHTS, function (v) { c.flights = { kind: v, value: v === 'region' ? 'dom' : '' }; keep(); }),
      fl.kind === 'terminal' ? el('div', { class: 'ask' }, el('label', { for: 'flights-terminal-' + code }, say('Terminal')),
        el('input', { type: 'text', id: 'flights-terminal-' + code, class: 'field short', value: fl.value, maxlength: '4', autocomplete: 'off', spellcheck: 'false', disabled: !may, on: { input: function (e) { fl.value = e.target.value; } } }),
        el('p', { class: 'hint' }, say('Like 1, 3 or B.'))) : null,
      fl.kind === 'airline' ? el('div', { class: 'ask' }, el('label', { for: 'flights-airline-' + code }, say('Airline')),
        finder({ id: 'flights-airline-' + code, label: 'Airline', hint: 'Type a name or code', shown: fl.value ? airlineName(fl.value) : '', options: AIRLINES, free: /^[A-Z0-9]{2,3}$/, disabled: !may, none: 'No airline by that name. Its two-letter code works too.',
          pick: function (a) { fl.value = a; keep(); } })) : null,
      fl.kind === 'region' ? list('flights-region-' + code, say('Kind of flight'), say('Kind of flight'), fl.value, SCREEN_REGIONS, function (v) { fl.value = v; keep(); }) : null);
  }
  function removeScreen(s) {
    question({
      title: later('Remove {name}?', { name: s.called }), yes: 'Remove it',
      body: [later('The TV with the code {code} stops showing {shows} and goes back to showing its code.', { code: s.code, shows: function () { return small(showsWords(s)); } }), 'To use it again, add it with that code.'],
      run: function () {
        save({
          line: 'screens', record: 'screens', airport: s.airport, words: later('Removed {name} ({code}). The TV shows its code within 2 minutes.', { name: s.called, code: s.code }), busy: 'Removing...',
          send: function () { return { method: 'DELETE', path: '/api/screens/' + s.code }; },
          kept: function (a) { return a.success === true && a.id === s.code; },
          done: function () { delete state.screens.data[s.code]; state.screens = fresher(state.screens.data); }
        });
      }
    });
  }

  // ── MEDIA ─────────────────────────────────────────────────────────────────
  // The library and the ads belong to every airport. A gate screen reads them
  // again every 5 minutes and plays the new lists from its next turn
  // (_fidsMediaPoll, fids-core.js).
  var GATE_LATER = 'The gate screens take the change within about 5 minutes.';

  function mediaView() {
    var manager = !isAdmin() && canHere();
    var top = [heading('Media', 'Pictures and videos, and which gate screens play them.', isAdmin() || manager, false),
      manager ? el('p', { class: 'notice' }, say('Look only, but for Videos at the gates. An Admin can change the rest.')) : null];
    if (!ready(state.library)) return [top, waiting(state.library, 'the library', loadMedia)];
    return [top, el('div', { class: 'cards single' }, videosCard(), adsCard(), libraryCard())];
  }
  // v24277 — the one choice of this section that belongs to the airport at the top
  function videosCard() {
    var box = state.config[state.airport];
    if (!ready(box)) return waiting(box, later('how often a video plays at {airport}', { airport: placed(state.airport) }), loadConfig);
    return simpleCard({
      key: 'videos', title: 'Videos at the gates', ask: 'How often a video plays', field: 'videoEvery', options: VIDEO_EVERY, where: 'the gate screens',
      hint: later('On each gate screen of {airport}. Pictures and the other pages play in between.', { airport: named(state.airport) })
    });
  }
  function itemById(id) { return (ready(state.library) ? state.library.data : []).filter(function (i) { return i.id === id; })[0] || null; }
  /** Its name, or our words for none: as a value of say() or later(), and said now. */
  function itemCalled(i) { return tidy(i.label) || later('No name'); }
  function itemName(i) { return spoken(itemCalled(i)); }
  function isPlaylist(i) { return i.source === 'youtube' && i.ytType === 'playlist'; }
  function isSvg(i) { return /svg/i.test(String(i.mimeType || '')) || /\.svg$/i.test(bare(i.url)); }
  function itemWords(i) {
    if (i.source === 'youtube') return say(isPlaylist(i) ? 'YouTube playlist' : 'YouTube video');
    return [say(i.type === 'video' ? 'Video' : 'Picture'), fileSize(i.sizeBytes)].filter(Boolean).join(', ');
  }
  /**
   * How the gate screens play an ad: its time on screen, and for a video its
   * loop (v24240). When the time is up, the video under way plays to its end.
   * A single video played once ends its turn at its own end, whatever its
   * time, and so does a YouTube video with no time typed (fids-core.js makes
   * it play once). A playlist with no time typed plays one whole video each
   * turn. Then the flights it is kept to, when it is (v24275).
   */
  function playWords(i) {
    var cities = adCities(i);
    return cities.length ? say('{how}. Only on flights to {cities}', { how: timeWords(i), cities: cities.map(place).join(', ') }) : timeWords(i);
  }
  function timeWords(i) {
    var secs = adSeconds(i), t = { time: secondsWords(secs) };
    if (i.type !== 'video') return say('On screen {time}', t);
    if (isPlaylist(i)) {
      if (!secs) return say('Playlist: one whole video each turn');
      return adLoops(i) ? say('Loops the playlist, the next video each turn, on screen {time}, then to the end of the video under way', t)
        : say('Plays the playlist once, the next video each turn, on screen up to {time}, then to the end of the video under way', t);
    }
    if (!adLoops(i) || (i.source === 'youtube' && !secs)) return say('Plays once, to its end');
    return say('Loops, on screen {time}, then to the end of the video under way', t);
  }
  /** The line under an ad: what it is and how it plays (a playlist says it once). */
  function adLine(i) { return (isPlaylist(i) && !adSeconds(i) ? playWords(i) : itemWords(i) + '. ' + playWords(i)) + '.'; }
  function secondsWords(secs) { return secs ? say('{n} seconds', { n: secs }) : say('the usual {n} seconds', { n: AD_SECONDS.usual }); }
  function thumb(i) {
    var url = i.type === 'image' ? pictureUrl(i.url) : '';
    return el('span', { class: 'thumb' }, url ? picture(url) : el('span', { class: 'thumb-video' }, icon(i.type === 'video' ? 'play' : 'media')));
  }
  function bare(address) { return String(address || '').split('?')[0]; }
  /** The airports that have this picture as their logo, as the server finds them (logoUsesItem, fids-proxy.js). */
  function logoOf(i) {
    if (!ready(state.logos) || i.source === 'youtube') return [];
    var url = bare(i.url);
    return codesOf(state.logos.data.filter(function (a) { return (a.logoId && a.logoId === i.id) || (url && bare(a.logoUrl) === url); }).map(function (a) { return a.code; })).sort();
  }
  function logoWords(codes) { return say('It is the logo of {airports}.', { airports: codes.map(place).join(', ') }); }
  function usedBy(id) {
    var ads = ready(state.ads) ? state.ads.data : {};
    return Object.keys(ads).filter(function (c) { return adIds(ads[c]).indexOf(id) !== -1; }).sort();
  }
  function adIds(entry) {
    var e = plainObject(entry), out = [];
    ['videos', 'images'].forEach(function (slot) { var l = plainObject(e[slot]).itemIds; if (Array.isArray(l)) out = out.concat(l); });
    return out;
  }
  /** v24285 — the TVs that show this picture as their background (choices.bg,
   *  or the line they go back to: the server takes it off both). */
  function backgroundOf(id) {
    var all = ready(state.screens) ? state.screens.data : {};
    var has = function (c) { var bg = plainObject(plainObject(c).bg); return bg.mode === 'custom' && Array.isArray(bg.pics) && bg.pics.indexOf(id) !== -1; };
    return Object.keys(all).filter(function (code) {
      var s = plainObject(all[code]);
      return has(s.choices) || has(plainObject(s.before).choices);
    }).sort().map(function (code) { var n = tidy(plainObject(all[code]).name); return n ? n + ' (' + code + ')' : code; });
  }

  function libraryCard() {
    var f = state.filter, admin = isAdmin();
    var items = state.library.data.filter(function (i) { return (!f.kind || (i.category || 'ads') === f.kind) && fold(i.label).indexOf(fold(f.words)) !== -1; })
      .sort(function (a, b) { return (Number(b.uploadedAt) || 0) - (Number(a.uploadedAt) || 0); });
    return el('section', { class: 'card', 'aria-label': say('Library') },
      el('div', { class: 'between' }, el('h2', {}, say('Library')), el('span', { class: 'quiet' }, count(state.library.data.length, '{n} item', '{n} items'))),
      admin ? el('div', { class: 'actions left' }, button('Add a file', { id: 'add-file', on: { click: filePanel } }, 'primary'), button('Add a YouTube video or playlist', { id: 'add-youtube', on: { click: youtubePanel } }),
        button('Search stock pictures', { id: 'add-stock', on: { click: stockPanel } })) : null,
      line('library'),
      otherLogos(admin),
      el('div', { class: 'filters' },
        choice({ id: 'kind', label: 'Kind', options: [{ value: '', label: 'All' }].concat(MEDIA_KINDS), value: f.kind, pick: function (v) { f.kind = v; f.shown = 24; draw(); } }),
        searchField({ id: 'library-words', placeholder: say('Find by name'), 'aria-label': say('Find in the library by name'), value: f.words }, function (t) { f.words = t; f.shown = 24; draw(); })),
      items.length ? el('ul', { class: 'grid' }, items.slice(0, f.shown).map(function (i) {
        return el('li', {}, el('button', { type: 'button', class: 'tile-button', id: 'item-' + i.id, on: { click: function () { itemPanel(i.id); } } },
          thumb(i), el('span', { class: 'thumb-name' }, itemName(i)), el('span', { class: 'thumb-words' }, itemWords(i))));
      })) : el('p', { class: 'quiet' }, say(f.words || f.kind ? 'Nothing here by that name and kind.' : 'The library is empty.')),
      items.length > f.shown ? el('div', { class: 'actions left' }, button(later('Show more ({n})', { n: items.length - f.shown }), { id: 'more-items', on: { click: function () { f.shown += 24; draw(); } } })) : null);
  }
  function takeLibrary(a) { var l = plainObject(a.library).items; if (Array.isArray(l)) state.library = fresher(l.filter(function (i) { return i && i.id; })); }
  function hasItem(a, id) { var l = plainObject(a.library).items; return Array.isArray(l) && l.some(function (i) { return i && i.id === id; }); }

  // ── ONE ITEM OF THE LIBRARY, IN ONE WINDOW (v24285) ───────────────────────
  // Its name, what it is for, and for an ad how it plays, how it sits in its
  // place and which flights it plays on: all of it with one Save (one PATCH,
  // checked whole by the server: handlePatchLibraryItem). An airline logo
  // says which airlines it stands for at the gates of the airport at the top;
  // those are kept on their own (overrides:<airport>), so they change at once.
  // How an ad sits in its place on a gate screen (fit and posY on the item,
  // read by renderGateAd in fids-core.js): all of it, or filling the place
  // with a part kept in view.
  var AD_FITS = [
    { value: 'contain', label: 'Show all of it' },
    { value: 'cover', label: 'Fill the place' }
  ];
  var AD_PLACES = [
    { value: 0, label: 'Top' },
    { value: 50, label: 'Middle' },
    { value: 100, label: 'Bottom' }
  ];
  /** What the window shows of an item, as it is kept. */
  function itemForm(i) {
    return { name: tidy(i.label), kind: i.category || 'ads', seconds: adSeconds(i) ? String(adSeconds(i)) : '', loops: adLoops(i),
      fit: i.fit === 'cover' ? 'cover' : 'contain', posY: i.posY === 0 || i.posY === 100 ? i.posY : 50, only: adCities(i).length > 0, cities: adCities(i) };
  }
  /** v24285 — which of the time and the loop an ad shows: a single video
   *  played once ends at its own end, so it has no time; a YouTube video with
   *  no time plays once, so it has no loop until one is typed. */
  function playShown(i, f) {
    var video = i.type === 'video', single = video && !isPlaylist(i), yt = i.source === 'youtube', typed = !!tidy(f.seconds);
    return { loop: video && !(yt && !typed), time: !(single && !f.loops && (!yt || typed)) };
  }
  /** The kinds an item can be: a video is an ad, an SVG a logo, a picture any. */
  function kindsFor(i) {
    if (i.type === 'video' || i.source === 'youtube') return UPLOAD_KINDS.filter(function (k) { return k.value === 'ads'; });
    if (isSvg(i)) return UPLOAD_KINDS.filter(function (k) { return /logo$/.test(k.value); });
    return UPLOAD_KINDS;
  }
  function itemPanel(id) {
    var first = itemById(id);
    if (!first) return;
    var f = itemForm(first);
    state.lines.item = null; state.lines.override = null;
    // the TVs a picture is the background of, named before it is deleted
    if (first.type === 'image' && isAdmin() && screensAllowed()) loadScreens(false);
    // the cities in any order are the same cities
    var plain = function (x) { var c = JSON.parse(JSON.stringify(x)); c.cities.sort(); return JSON.stringify(c); };
    var same = function (i) { return plain(f) === plain(itemForm(i)); };
    var press = function () {
      var i = itemById(id);
      if (!i) return;
      var label = tidy(f.name).slice(0, 80), was = itemForm(i), body = {}, play = {}, ad = f.kind === 'ads';
      if (!label) { note('item', 'bad', 'Give it a name.'); return; }
      if (label !== was.name) body.label = label;
      if (f.kind !== was.kind) body.category = f.kind;
      var secs = null, typed = tidy(f.seconds), sentCities = f.only ? f.cities.slice() : [], show = playShown(i, f);
      if (ad) {
        // what is not shown is not changed
        if (!show.time) { typed = ''; secs = adSeconds(i) || null; }
        if (typed) {
          secs = /^\d+$/.test(typed) ? Number(typed) : NaN;
          if (!(secs >= AD_SECONDS.least && secs <= AD_SECONDS.most)) { note('item', 'bad', later('Give a number of seconds from {least} to {most}, or leave it empty for the usual {usual}.', AD_SECONDS)); return; }
        }
        if (f.only && !sentCities.length) { note('item', 'bad', 'Not saved: no city is picked. Add one, or choose "Every flight of the airline".'); return; }
        if (sentCities.length > AD_CITIES_MOST) { note('item', 'bad', later('Not saved: that is {n} cities. Pick {most} at most.', { n: sentCities.length, most: AD_CITIES_MOST })); return; }
        if ((secs || 0) !== adSeconds(i)) play.duration = secs;
        if (show.loop && f.loops !== was.loops) play.loop = f.loops;
        if (sentCities.slice().sort().join() !== adCities(i).slice().sort().join()) play.to = sentCities.length ? sentCities : null;
        if (Object.keys(play).length) body.playback = play;
        if (i.source !== 'youtube') {
          if (f.fit !== was.fit) body.fit = f.fit === 'cover' ? 'cover' : null;
          if (f.fit === 'cover' && f.posY !== was.posY) body.posY = f.posY;
        }
      }
      if (!Object.keys(body).length) { note('item', '', ''); return; }
      save({
        line: 'item', record: 'library', what: later('"{name}"', { name: label }),
        words: later(body.category ? 'Saved: "{name}" is {kind} now. {when}' : 'Saved: "{name}". {when}', { name: label, kind: function () { return small(sayLabel(UPLOAD_KINDS, f.kind)); }, when: later(GATE_LATER) }),
        send: function () { return { method: 'PATCH', path: '/api/media-library/' + encodeURIComponent(id), body: body }; },
        // an airline logo that stands for an airline at the gates stays one
        why: function (a) { var airlines = standingFor(a); return airlines ? later('Not saved: at the gates, it stands for {airlines}. Remove that first. Then it can be something else.', { airlines: airlines }) : ''; },
        kept: function (a) {
          var k = plainObject(a.item), now = itemForm(k);
          return k.id === id && now.name === label && now.kind === f.kind && (!ad || (adSeconds(k) === (secs || 0) && sameCities(adCities(k), sentCities)
            && (!show.loop || now.loops === f.loops) && (i.source === 'youtube' || (now.fit === f.fit && (f.fit !== 'cover' || now.posY === f.posY)))));
        },
        done: takeLibrary
      });
    };
    var panel = openPanel({
      title: 'Library item', wide: true,
      // something changed here and not saved
      typed: function () { var i = itemById(id); return !!i && isAdmin() && !same(i); },
      draw: function () {
        var i = itemById(id);
        if (!i) return el('p', {}, say('It is not in the library any more.'));
        var url = pictureUrl(i.url), used = usedBy(id), admin = isAdmin(), logos = logoOf(i), kinds = kindsFor(i), ad = f.kind === 'ads';
        var keep = function () { note('item', '', ''); panel.draw(); };
        return [
          el('div', { class: 'viewer' }, url ? (i.type === 'video' ? el('video', { src: url, controls: true, preload: 'metadata', playsinline: true }) : picture(url, itemName(i))) : el('p', { class: 'quiet' }, i.source === 'youtube' ? say('{what}, plays from YouTube', { what: itemWords(i) }) : say('This page cannot show it.'))),
          el('div', { class: 'ask' }, el('label', { for: 'item-name' }, say('Name')),
            el('input', { type: 'text', id: 'item-name', class: 'field', maxlength: '80', value: f.name, disabled: !admin, on: { input: function (e) { f.name = e.target.value; }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); press(); } } } })),
          kinds.length > 1 ? el('div', { class: 'ask' }, el('span', { class: 'over' }, say('What it is for')),
            choice({ id: 'item-kind', label: 'What it is for', options: kinds, value: f.kind, disabled: !admin, stack: true, pick: function (v) { f.kind = v; keep(); } })) : null,
          ad ? playControls(i, admin, keep) : null,
          ad && i.source !== 'youtube' ? frameControls(i, admin, keep) : null,
          ad ? flightControls(admin, keep) : null,
          // kept as an airline logo, the airlines it stands for stay in view
          // while another kind is picked: they go first (handlePatchLibraryItem)
          f.kind === 'airline-logo' || i.category === 'airline-logo' ? standsFor(i, admin) : null,
          el('p', { class: 'quiet' }, say(when(Number(i.uploadedAt)) ? '{what}. Added {date}.' : '{what}. Added some time ago.', { what: itemWords(i), date: when(Number(i.uploadedAt)) })),
          (i.category || 'ads') === 'ads' ? el('p', { class: 'quiet', id: 'item-used' }, usedWords(used)) : null,
          logos.length ? el('p', { class: 'quiet', id: 'item-logo-of' }, logoWords(logos)) : null,
          line('item'),
          el('div', { class: 'actions foot' },
            admin ? button('Delete it', { id: 'delete-item', on: { click: function () { deleteItem(i, used); } } }, 'quiet-danger') : null,
            button(admin ? 'Cancel' : 'Close', { on: { click: function () { panel.dismiss(); } } }),
            admin ? button('Save', { id: 'save-item', on: { click: press } }, 'primary') : null)
        ];
      }
    });
    // How long the gate screens show it, and whether a video loops. A single
    // video played once ends at its own end, so it has no time; a YouTube
    // video with no time plays once, so it has no loop until one is typed.
    function playControls(i, admin, keep) {
      var yt = i.source === 'youtube', typed = !!tidy(f.seconds), shown = playShown(i, f), showLoop = shown.loop, showTime = shown.time;
      return el('div', { class: 'ask', id: 'item-play-part' },
        showLoop ? el('span', { class: 'over' }, say('When the video ends')) : null,
        showLoop ? choice({ id: 'item-loop', label: 'When the video ends', options: [{ value: 'on', label: isPlaylist(i) ? 'Loop the playlist' : 'Loop it' }, { value: 'off', label: 'Play it once, then move on' }], value: f.loops ? 'on' : 'off', disabled: !admin, pick: function (v) { f.loops = v === 'on'; keep(); } }) : null,
        showTime ? el('label', { for: 'item-seconds' }, say('Time on screen, in seconds')) : null,
        showTime ? el('input', { type: 'text', id: 'item-seconds', class: 'field short', inputmode: 'numeric', maxlength: '3', placeholder: yt ? '' : String(AD_SECONDS.usual), value: f.seconds, disabled: !admin,
          on: { input: function (e) { var had = !!tidy(f.seconds); f.seconds = e.target.value; if (had !== !!tidy(f.seconds)) keep(); }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); press(); } } } }) : null,
        showTime ? el('p', { class: 'hint' }, isPlaylist(i) && !typed ? say('Playlist: one whole video each turn.') : yt && !typed ? say('Empty: it plays once, to its end.')
          : say('From {least} to {most}. Empty: the usual {usual}.', AD_SECONDS)) : null);
    }
    // v24285 — how a picture or a video sits in its place on a gate screen
    function frameControls(i, admin, keep) {
      return el('div', { class: 'ask', id: 'item-frame-part' },
        el('span', { class: 'over' }, say('In its place')),
        choice({ id: 'item-fit', label: 'In its place', options: AD_FITS, value: f.fit, disabled: !admin, pick: function (v) { f.fit = v; keep(); } }),
        f.fit === 'cover' ? [el('span', { class: 'over over-gap' }, say('Keep in view')),
          choice({ id: 'item-pos', label: 'Keep in view', options: AD_PLACES, value: f.posY, disabled: !admin, pick: function (v) { f.posY = v; keep(); } })] : null);
    }
    // v24275 — which flights it plays on, by where they go (playback.to): a
    // video about a city plays to the people going there, not to the ones
    // leaving it.
    function flightControls(admin, keep) {
      var add = f.cities.length ? 'Add another city' : 'Add a city';
      return el('div', { class: 'ask', id: 'item-flights-part' },
        el('span', { class: 'over' }, say('Which flights')),
        choice({ id: 'item-flights', label: 'Which flights', options: [{ value: 'every', label: 'Every flight of the airline' }, { value: 'only', label: 'Only flights to these cities' }], value: f.only ? 'only' : 'every', disabled: !admin, pick: function (v) { f.only = v === 'only'; keep(); } }),
        f.only ? [
          el('p', { class: 'hint' }, say('At the gate of a flight that goes there, or stops there on the way, at any airport.')),
          f.cities.length ? el('ul', { class: 'rows', 'aria-label': say('Cities picked') }, f.cities.map(function (c) {
            return el('li', {}, el('span', { class: 'row-words' }, el('b', {}, place(c))),
              admin ? button('Remove', { id: 'flight-off-' + c, 'aria-label': say('Remove {name}', { name: place(c) }), on: { click: function () { f.cities.splice(f.cities.indexOf(c), 1); keep(); focusAgain('save-item'); } } }, 'quiet-danger') : null);
          })) : null,
          admin ? el('div', { class: 'ask' }, el('label', { for: 'flights-find' }, say(add)),
            finder({ id: 'flights-find', label: add, hint: 'Type a name or code', free: /^[A-Z]{3}$/, none: 'No airport of ours by that name. Its own three-letter code works too: JFK, not NYC.',
              options: airportChoices(function (c) { return f.cities.indexOf(c) === -1; }),
              pick: function (c) { if (f.cities.indexOf(c) === -1) f.cities.push(c); keep(); } })) : null
        ] : null);
    }
  }
  function sameCities(a, b) { return a.slice().sort().join() === b.slice().sort().join(); }
  /** The airlines a logo stands for at the gates, as a refusal of the server
   *  names them (409, airlines: [{ airline, airport }]), said when shown; or
   *  null. */
  function standingFor(a) {
    var airlines = a.status === 409 && a.data && Array.isArray(a.data.airlines) ? a.data.airlines.filter(function (u) { return u && codesOf([u.airport]).length; }) : [];
    return airlines.length ? function () {
      return airlines.map(function (u) {
        return say('{airline} at {airport}', { airline: u.airline ? airlineName(u.airline) : say('an airline'), airport: place(codesOf([u.airport])[0]) });
      }).join(', ');
    } : null;
  }

  // ── AN AIRLINE LOGO OF THE LIBRARY AT THE GATES (v24285) ──────────────────
  // At the gates of one airport, an airline can show a logo of the library
  // instead of its usual one (overrides:<airport>; the gates read it within
  // 5 minutes: getAirlineLogoOverride, fids-core.js). Only an Admin changes it.
  function loadOverrides(code, again) {
    load(state.overrides, code, function () { return read('/api/airline-override/' + encodeURIComponent(code)).then(function (d) { return plainObject(d.overrides); }); }, again);
  }
  function standsFor(i, admin) {
    var code = state.airport, box = state.overrides[code];
    if ((i.category || 'ads') !== 'airline-logo') return el('p', { class: 'hint', id: 'item-stands-for' }, say('Save it as an airline logo first. Then pick the airline it stands for.'));
    if (!pictureUrl(i.url)) return null;
    if (!box) loadOverrides(code);
    // a read that failed: what failed, and Try again, as everywhere on the page
    if (!ready(box)) return box && box.failed ? el('div', { class: 'ask', id: 'item-stands-for' },
      el('p', { class: 'line bad' }, el('span', { class: 'mark' }, icon('warn')), el('span', {}, notReadLine(later('the airline logos of {airport}', { airport: placed(code) }), box.status))),
      outcome(box.status) === 'not-admin' ? null : el('div', { class: 'actions left' }, button('Try again', { id: 'stands-again', on: { click: function () { loadOverrides(code, true); draw(); } } })))
      : el('p', { class: 'quiet' }, say('Reading the airline logos of {airport}...', { airport: place(code) }));
    var mine = Object.keys(box.data).filter(function (al) { return plainObject(box.data[al]).library_id === i.id; }).sort();
    return el('div', { class: 'ask', id: 'item-stands-for' },
      el('span', { class: 'over' }, say('At the gates of {airport}, it stands for', { airport: place(code) })),
      // (the boards keep a band file or a lettering of their own first: fids-core.js, the band of the gate)
      el('p', { class: 'hint' }, say('It shows where the gate screens have no logo of their own for that airline. Air Canada and most large airlines keep theirs.')),
      mine.length ? el('ul', { class: 'rows' }, mine.map(function (al) {
        return el('li', {}, el('span', { class: 'row-words' }, el('b', {}, airlineName(al))),
          admin ? button('Remove', { id: 'stands-off-' + al, 'aria-label': say('Remove {name}', { name: airlineName(al) }), on: { click: function () { standOff(code, al, i); } } }, 'quiet-danger') : null);
      })) : el('p', { class: 'quiet' }, say('No airline yet: each shows its usual logo.')),
      admin ? el('div', { class: 'ask' }, el('label', { for: 'stands-find' }, say('Add an airline')),
        finder({ id: 'stands-find', label: 'Add an airline', hint: 'Type a name or code', options: AIRLINES.filter(function (a) { return mine.indexOf(a[0]) === -1; }), free: /^[A-Z0-9]{2,3}$/,
          none: 'No airline by that name. Its two-letter code works too.', pick: function (al) { standFor(code, al, i); } })) : null,
      line('override'));
  }
  function takeOverride(code, al, value) {
    var box = state.overrides[code], next = {};
    Object.keys(ready(box) ? box.data : {}).forEach(function (k) { next[k] = box.data[k]; });
    if (value) next[al] = value; else delete next[al];
    state.overrides[code] = fresher(next);
  }
  function standFor(code, al, i) {
    save({
      line: 'override', record: 'overrides:' + code, what: later('The logo of {airline} at {airport}', { airline: airlineName(al), airport: placed(code) }),
      words: later('Saved: "{name}" stands for {airline} at the gates of {airport}. {when}', { airline: airlineName(al), name: itemCalled(i), airport: placed(code), when: later(GATE_LATER) }),
      send: function () { return { method: 'PUT', path: '/api/airline-override/' + encodeURIComponent(code) + '/' + encodeURIComponent(al), body: { library_id: i.id } }; },
      kept: function (a) { return a.success === true && plainObject(a.override).library_id === i.id; },
      done: function (a) { takeOverride(code, al, a.override); }
    });
  }
  function standOff(code, al, i) {
    save({
      line: 'override', record: 'overrides:' + code, what: later('The logo of {airline} at {airport}', { airline: airlineName(al), airport: placed(code) }),
      words: later('{airline} shows its usual logo at the gates of {airport} again. {when}', { airline: airlineName(al), airport: placed(code), when: later(GATE_LATER) }), busy: 'Removing...',
      send: function () { return { method: 'DELETE', path: '/api/airline-override/' + encodeURIComponent(code) + '/' + encodeURIComponent(al) }; },
      kept: function (a) { return a.success === true; },
      done: function () { takeOverride(code, al, null); }
    });
  }

  // v24285 — AIRLINE LOGOS AT THE GATES THAT NO WINDOW OF THE LIBRARY HAS:
  // one uploaded for the airline alone (r2Key, the old way: the menu of the
  // boards, until v24285), or a picture of the library that is not an airline
  // logo any more. The gates still draw them (getAirlineLogoOverride,
  // fids-core.js), so they are listed here, with Remove, and only when there
  // is one.
  function otherLogos(admin) {
    var code = state.airport, box = state.overrides[code];
    if (!box) loadOverrides(code);
    if (!ready(box)) return null;
    var shown = function (al) {
      var i = itemById(plainObject(box.data[al]).library_id);
      return !!i && i.category === 'airline-logo' && !!pictureUrl(i.url);
    };
    var others = Object.keys(box.data).filter(function (al) { return !shown(al); }).sort();
    if (!others.length) return null;
    return el('div', { class: 'ask', id: 'other-logos' },
      el('span', { class: 'over' }, say('Other airline logos at {airport}', { airport: place(code) })),
      el('p', { class: 'hint' }, say('Shown at the gates instead of the usual logo, and in no window of the library.')),
      el('ul', { class: 'rows' }, others.map(function (al) {
        var ov = plainObject(box.data[al]), url = pictureUrl(ov.url), i = itemById(ov.library_id);
        return el('li', {}, url ? el('span', { class: 'thumb' }, picture(url, airlineName(al))) : null,
          el('span', { class: 'row-words' }, el('b', {}, airlineName(al)),
            el('span', {}, i ? say('From the library: "{name}".', { name: itemName(i) }) : say('Not in the library.'))),
          admin ? button('Remove', { id: 'other-off-' + al, 'aria-label': say('Remove {name}', { name: airlineName(al) }), on: { click: function () { otherOff(code, al, ov); } } }, 'quiet-danger') : null);
      })));
  }
  function otherOff(code, al, ov) {
    question({
      title: later('Remove this logo of {airline}?', { airline: airlineName(al) }), yes: 'Remove it',
      body: [later('At the gates of {airport}, {airline} shows its usual logo again.', { airline: airlineName(al), airport: placed(code) }),
        ov.r2Key ? 'Its file is deleted. It is not in the library, so it cannot be brought back.' : ''].filter(Boolean),
      run: function () {
        save({
          line: 'library', record: 'overrides:' + code, what: later('The logo of {airline} at {airport}', { airline: airlineName(al), airport: placed(code) }),
          words: later('{airline} shows its usual logo at the gates of {airport} again. {when}', { airline: airlineName(al), airport: placed(code), when: later(GATE_LATER) }), busy: 'Removing...',
          send: function () { return { method: 'DELETE', path: '/api/airline-override/' + encodeURIComponent(code) + '/' + encodeURIComponent(al) }; },
          kept: function (a) { return a.success === true; },
          done: function () { takeOverride(code, al, null); }
        });
      }
    });
  }

  // v24247 — THE LOGO OF AN AIRPORT IS NOT DELETED. The server refuses it
  // (handleDeleteLibraryItem, 409 with the airports); this page names them
  // first, and says what to do instead.
  function logoInstead(codes) {
    return codes.length > 1 ? 'Under Airport, pick another logo for those airports or take their logo off. Then this one can be deleted.'
      : 'Under Airport, pick another logo for that airport or take its logo off. Then this one can be deleted.';
  }
  function deleteItem(i, used) {
    var logos = logoOf(i), tvs = i.type === 'image' ? backgroundOf(i.id) : [];
    if (logos.length) {
      question({ title: later('"{name}" cannot be deleted', { name: itemCalled(i) }), body: [function () { return logoWords(logos); }, logoInstead(logos)] });
      return;
    }
    question({
      title: later('Delete "{name}"?', { name: itemCalled(i) }), yes: 'Delete it',
      body: ['It is taken out of the library and its file is deleted. It cannot be brought back.',
        used.length ? later('It stops playing on the gate screens of {airlines}.', { airlines: used.map(airlineName).join(', ') }) : '',
        tvs.length ? later('It is taken off the background of {screens}.', { screens: tvs.join(', ') }) : '',
        i.category === 'airport-logo' ? (ready(state.logos) ? 'No airport has it as its logo.' : 'If an airport has it as its logo, it is not deleted.') : ''].filter(Boolean),
      run: function () {
        save({
          line: 'library', record: 'library', words: later('Deleted "{name}" from the library.', { name: itemCalled(i) }), busy: 'Deleting...',
          send: function () { return { method: 'DELETE', path: '/api/media-library/' + encodeURIComponent(i.id) }; },
          why: function (a) {
            var codes = a.status === 409 && a.data ? codesOf(a.data.airports) : [];
            if (codes.length) return function () { return say('Not deleted: {reason}', { reason: smallFirst(logoWords(codes)) }) + ' ' + say(logoInstead(codes)); };
            // an airline logo that stands for an airline at the gates of an airport
            var airlines = standingFor(a);
            return airlines ? later('Not deleted: at the gates, it stands for {airlines}. Remove that first, in its window. Then this one can be deleted.', { airlines: airlines }) : '';
          },
          kept: function (a) { return a.success === true && !hasItem(a, i.id); },
          done: function (a) { takeLibrary(a); loadMedia(true); if (tvs.length) loadScreens(true); }
        }).then(function (ok) { if (!ok) loadMedia(true); });
      }
    });
  }
  function filePanel() {
    var kind = 'ads', name = '', file = null;
    state.lines.file = null;
    var panel = openPanel({
      title: 'Add a file to the library', typed: function () { return !!file || !!tidy(name); }, draw: function () {
        return [
          el('div', { class: 'ask' }, el('span', { class: 'over' }, say('What it is for')), choice({ id: 'file-kind', label: 'What it is for', options: UPLOAD_KINDS, value: kind, pick: function (v) { kind = v; panel.draw(); } })),
          el('div', { class: 'ask' }, el('span', { class: 'over' }, say('File')),
            el('div', { class: 'together' }, uploadButton('file', file ? 'Choose another' : 'Choose a file', fileTypes(kind), function (f) {
              file = f; if (!tidy(name)) name = f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
              var problem = fileProblem(f, kind);
              note('file', problem ? 'bad' : '', problem); panel.draw();
            }), file ? el('span', { class: 'quiet' }, file.name + ', ' + fileSize(file.size)) : null),
            el('p', { class: 'hint', id: 'file-words' }, fileWords(kind))),
          el('div', { class: 'ask' }, el('label', { for: 'file-name' }, say('Name')), el('input', { type: 'text', id: 'file-name', class: 'field', maxlength: '80', value: name, on: { input: function (e) { name = e.target.value; } } })),
          line('file'),
          el('div', { class: 'actions' }, button('Cancel', { on: { click: function () { panel.dismiss(); } } }), button('Upload', { id: 'upload', on: { click: send } }, 'primary'))
        ];
      }
    });
    function send() {
      var problem = fileProblem(file, kind) || (tidy(name) ? '' : 'Give it a name.');
      if (problem) { note('file', 'bad', problem); return; }
      var label = tidy(name).slice(0, 80), sent = file, forWhat = kind;
      save({
        line: 'file', record: 'library', what: later('The file "{name}"', { name: label }), words: function () { return say('Added "{name}" to the library.', { name: label }) + (UPLOADED_WORDS[forWhat] ? ' ' + say(UPLOADED_WORDS[forWhat]) : ''); }, busy: 'Uploading... Keep this page open.',
        send: function () { return { method: 'POST', path: '/api/media-library/upload?label=' + encodeURIComponent(label) + '&category=' + forWhat, raw: sent, type: sent.type }; },
        kept: function (a) { var i = plainObject(a.item); return !!i.id && i.category === forWhat && hasItem(a, i.id); }, done: takeLibrary,
        after: function () {
          state.filter = { kind: forWhat, words: '', shown: 24 };
          state.lines.library = state.lines.file; state.lines.file = null; panel.close();
        }
      });
    }
  }
  function youtubePanel() {
    var address = '', name = '';
    state.lines.youtube = null;
    var send = function () {
      var ref = youtubeRef(address), label = tidy(name).slice(0, 80);
      if (ref && ref.problem) { note('youtube', 'bad', 'That is a YouTube mix or a list of your own, made for one viewer: a gate screen cannot play it. Use a playlist or a video.'); return; }
      if (!ref) { note('youtube', 'bad', 'That is not the address of a YouTube video or playlist. Copy it from its own page.'); return; }
      if (!label) { note('youtube', 'bad', 'Give it a name.'); return; }
      var id = ref.ytId;
      save({
        line: 'youtube', record: 'library', what: later(ref.ytType === 'playlist' ? 'The playlist "{name}"' : 'The video "{name}"', { name: label }), words: function () { return say('Added "{name}" to the library.', { name: label }) + ' ' + say(UPLOADED_WORDS.ads); },
        send: function () { return { method: 'POST', path: '/api/media-library/youtube', body: { ytType: ref.ytType, ytId: id, label: label } }; },
        kept: function (a) { var i = plainObject(a.item); return i.ytId === id && i.ytType === ref.ytType && hasItem(a, i.id); }, done: takeLibrary,
        after: function () {
          state.filter = { kind: 'ads', words: '', shown: 24 };
          state.lines.library = state.lines.youtube; state.lines.youtube = null; panel.close();
        }
      });
    };
    var enter = function (e) { if (e.key === 'Enter') { e.preventDefault(); send(); } };
    var panel = openPanel({
      title: 'Add a YouTube video or playlist', focus: 'youtube-address', typed: function () { return !!tidy(address) || !!tidy(name); }, draw: function () {
        return [
          el('div', { class: 'ask' }, el('label', { for: 'youtube-address' }, say('Address of the video or playlist')), el('input', { type: 'text', id: 'youtube-address', class: 'field', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://www.youtube.com/watch?v=...', value: address, on: { input: function (e) { address = e.target.value; }, keydown: enter } }),
            el('p', { class: 'hint' }, say('Playlist: one whole video each turn.'))),
          el('div', { class: 'ask' }, el('label', { for: 'youtube-name' }, say('Name')), el('input', { type: 'text', id: 'youtube-name', class: 'field', maxlength: '80', value: name, on: { input: function (e) { name = e.target.value; }, keydown: enter } })),
          line('youtube'),
          el('div', { class: 'actions' }, button('Cancel', { on: { click: function () { panel.dismiss(); } } }), button('Add it', { id: 'add-it', on: { click: send } }, 'primary'))
        ];
      }
    });
  }

  // ── STOCK PICTURES (v24285) ───────────────────────────────────────────────
  // Found on Vecteezy through the server (the key stays there: /api/vecteezy),
  // and copied into the library as it is: photos, pictures without ground
  // (png) and videos. No vector drawings. Only an Admin.
  var STOCK_KINDS = [
    { value: 'photo', label: 'Photos' },
    { value: 'png', label: 'Pictures without ground' },
    { value: 'video', label: 'Videos' }
  ];
  // The small pictures of the results, from Vecteezy itself: only from its
  // picture address, the one _headers lets in.
  var STOCK_PICTURES = /^https:\/\/static\.vecteezy\.com\//;
  function stockPanel() {
    var s = { words: '', kind: 'photo', forWhat: 'ads', page: 0, last: 0, found: [], added: {} };
    state.lines.stock = null;
    var look = function (more) {
      var term = tidy(s.words);
      if (!term) { note('stock', 'bad', 'Type what to look for.'); return; }
      var page = more ? s.page + 1 : 1, kind = s.kind;
      note('stock', 'busy', 'Searching...');
      read('/api/vecteezy/search?term=' + encodeURIComponent(term) + '&content_type=' + kind + '&page=' + page + '&per_page=24').then(function (d) {
        var list = (Array.isArray(d.resources) ? d.resources : []).filter(function (r) { return r && /^\d+$/.test(String(r.id)); });
        s.found = more ? s.found.concat(list) : list; s.page = page; s.last = Number(d.lastPage) || page;
        note('stock', '', s.found.length ? '' : 'Nothing found. Try other words.');
        if (layers.indexOf(panel) !== -1) panel.draw();
      }, function (e) {
        var status = e instanceof Trouble ? e.status : 0;
        // (said when drawn, so a change of language says it again)
        note('stock', 'bad', status === 503 ? 'Stock pictures are not set up on the server.' : function () { return notReadLine('the stock pictures', status); });
      });
    };
    var add = function (r) {
      var label = (tidy(r.title) || '#' + r.id).slice(0, 80), forWhat = s.kind === 'video' ? 'ads' : s.forWhat;
      save({
        line: 'stock', record: 'library', what: later('The stock picture "{name}"', { name: label }), busy: 'Adding... Keep this page open.',
        words: function () { return say('Added "{name}" to the library.', { name: label }) + (UPLOADED_WORDS[forWhat] ? ' ' + say(UPLOADED_WORDS[forWhat]) : ''); },
        send: function () { return { method: 'POST', path: '/api/vecteezy/import', body: { id: String(r.id), label: label, category: forWhat } }; },
        kept: function (a) { var i = plainObject(a.item); return !!i.id && hasItem(a, i.id); },
        done: function (a) { takeLibrary(a); s.added[r.id] = true; }
      });
    };
    var panel = openPanel({
      title: 'Search stock pictures', wide: true, focus: 'stock-words',
      draw: function () {
        return [
          el('div', { class: 'together' },
            el('input', { type: 'search', id: 'stock-words', class: 'field', autocomplete: 'off', spellcheck: 'false', placeholder: say('What to look for'), 'aria-label': say('What to look for'), value: s.words,
              on: { input: function (e) { s.words = e.target.value; }, keydown: function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); look(false); } } } }),
            button('Search', { id: 'stock-go', on: { click: function () { look(false); } } }, 'primary')),
          el('div', { class: 'ask' }, el('span', { class: 'over' }, say('Kind')),
            choice({ id: 'stock-kind', label: 'Kind', options: STOCK_KINDS, value: s.kind, pick: function (v) { s.kind = v; s.found = []; s.page = 0; if (tidy(s.words)) look(false); else panel.draw(); } })),
          s.kind === 'video' ? el('p', { class: 'hint' }, say('Videos are ads.')) : el('div', { class: 'ask' }, el('span', { class: 'over' }, say('What it is for')),
            choice({ id: 'stock-for', label: 'What it is for', options: UPLOAD_KINDS, value: s.forWhat, pick: function (v) { s.forWhat = v; panel.draw(); } })),
          line('stock'),
          s.found.length ? el('ul', { class: 'grid' }, s.found.map(function (r, n) {
            var pic = STOCK_PICTURES.test(String(r.thumbnailUrl || '')) ? r.thumbnailUrl : '', title = tidy(r.title) || '#' + r.id;
            return el('li', {}, el('div', { class: 'tile-button stock' },
              el('span', { class: 'thumb' }, pic ? picture(pic) : el('span', { class: 'thumb-video' }, icon(s.kind === 'video' ? 'play' : 'media'))),
              el('span', { class: 'thumb-name' }, title),
              s.added[r.id] ? el('span', { class: 'thumb-words' }, say('In the library')) :
                button('Add it', { id: 'stock-add-' + n, 'aria-label': say('Add {name} to the library', { name: title }), on: { click: function () { add(r); } } })));
          })) : null,
          s.page && s.page < s.last ? el('div', { class: 'actions left' }, button('Show more', { id: 'stock-more', on: { click: function () { look(true); } } })) : null,
          el('div', { class: 'actions foot' }, button('Close', { on: { click: function () { panel.close(); } } }))
        ];
      }
    });
  }

  // ── ADS BY AIRLINE, AND FOR EVERY AIRLINE ─────────────────────────────────
  // v24285 — Every airline (EVERY here, every in /api/media-assignments) is
  // one more list: the gate screens play it where an airline has no ads of
  // its own (_resolveAssignedItems, fids-core.js).
  function adsCard() {
    if (!ready(state.ads)) return waiting(state.ads, 'the ads', loadMedia);
    var ads = state.ads.data, admin = isAdmin(), code = state.airline;
    var playing = Object.keys(ads).filter(function (c) { return c !== EVERY && adIds(ads[c]).length; }).sort(function (a, b) { return airlineName(a).localeCompare(airlineName(b)); });
    var ids = code ? adIds(ads[code]) : [];
    var pill = function (c, id) {
      return el('button', { type: 'button', id: id, class: 'pill' + (c === code ? ' on' : ''), 'aria-pressed': c === code ? 'true' : 'false', on: { click: function () { state.airline = c === code ? '' : c; state.lines.ads = null; draw(); } } },
        airlineName(c), el('span', { class: 'n' }, String(adIds(ads[c]).length)));
    };
    return card('Ads by airline', 'the gate screens of that airline, at every airport', [
      el('div', { class: 'picks' }, pill(EVERY, 'ads-every'), playing.map(function (c) { return pill(c, 'ads-' + c); })),
      el('div', { class: 'ask' }, el('label', { for: 'ads-airline' }, say(playing.length ? 'Another airline' : 'Airline')),
        finder({ id: 'ads-airline', label: 'Airline', hint: 'Type a name or code', options: AIRLINES, free: /^[A-Z0-9]{2}$/, none: 'No airline by that name. Its two-letter code works too.', pick: function (c) { state.airline = c; state.lines.ads = null; draw(); } })),
      code ? el('div', { class: 'ads' },
        el('div', { class: 'between' }, el('h3', {}, airlineName(code)), admin ? button('Add from the library', { id: 'add-ads', on: { click: function () { adsPanel(code); } } }, 'primary') : null),
        code === EVERY ? el('p', { class: 'hint' }, say('Plays where an airline has no ads of its own.')) : null,
        ids.length ? ['videos', 'images'].map(function (slot) { return adsList(code, slot, admin); })
          : el('p', { class: 'quiet' }, say(code === EVERY ? 'Nothing here yet.' : 'Nothing of yours plays here yet. Its gate screens show their usual pages.'))) : null,
      line('ads'),
      el('p', { class: 'hint' }, say('The YouTube streams play pictures only.'))
    ]);
  }
  /** One of an airline's two lists (videos, pictures). How it plays and its
   *  order only from two ads up; with One ad only, the others fold away. */
  function adsList(code, slot, admin) {
    var all = adIds(state.ads.data[code]);
    var entry = plainObject(plainObject(state.ads.data[code])[slot]);
    var list = Array.isArray(entry.itemIds) ? entry.itemIds : [];
    if (!list.length) return null;
    // the number of each row runs on across both lists, as adIds has them
    var from = slot === 'videos' ? 0 : all.length - list.length, many = list.length > 1, key = code + '/' + slot;
    var mode = state.adModes[key] || (entry.mode === 'single' ? 'single' : 'rotate');
    // the star goes where the gate screens play from: an ad no longer in the
    // library is skipped there, so the first one still in it takes the star
    var inLibrary = function (x) { return !!itemById(x); };
    var main = list.indexOf(entry.primaryId) !== -1 && inLibrary(entry.primaryId) ? entry.primaryId : (list.filter(inLibrary)[0] || list[0]);
    var films = slot === 'videos', folded = many && mode === 'single' && !state.adOpen[key];
    var shown = folded ? [main] : list;
    return el('div', { class: 'ad-list' },
      el('h4', {}, say(films ? 'Videos' : 'Pictures')),
      many ? choice({ id: 'ads-mode-' + slot, label: films ? 'How the videos play' : 'How the pictures play', options: AD_MODES, value: mode, disabled: !admin, pick: function (v) { adsMode(code, slot, v); } }) : null,
      many ? el('p', { class: 'hint' }, mode === 'single' ? say('Only the main ad plays.') + (adCities(itemById(main)).length ? ' ' + say('On a flight it is not for, the first ad for that flight plays instead.') : '') : say('They take turns, in this order, from the main ad.')) : null,
      el('ul', { class: 'rows' }, shown.map(function (id) {
        var k = list.indexOf(id), i = itemById(id), n = from + k, name = i ? itemCalled(i) : later('it'), isMain = many && id === main;
        return el('li', {}, i ? thumb(i) : null,
          el('span', { class: 'row-words' },
            el('b', {}, i ? itemName(i) : say('Not in the library any more'), isMain ? el('span', { class: 'main-mark' }, ' ★ ' + say('Main ad')) : null),
            el('span', {}, i ? adLine(i) : say('It does not play.'))),
          admin ? el('span', { class: 'actions' },
            !many || isMain || !i ? null : button('Make it the main ad', { id: 'ad-main-' + n, 'aria-label': say('Make {name} the main ad of {airline}', { name: name, airline: airlineName(code) }), on: { click: function () { adsMain(code, slot, id, name); } } }),
            many && mode !== 'single' && k > 0 ? button('Up', { id: 'ad-up-' + n, 'aria-label': say('Move {name} up', { name: name }), on: { click: function () { adsMove(code, slot, id, -1, name); } } }) : null,
            many && mode !== 'single' && k < list.length - 1 ? button('Down', { id: 'ad-down-' + n, 'aria-label': say('Move {name} down', { name: name }), on: { click: function () { adsMove(code, slot, id, 1, name); } } }) : null,
            button('Take off', { id: 'ad-off-' + n, 'aria-label': say('Take {name} off {airline}', { name: name, airline: airlineName(code) }), on: { click: function () { takeOff(code, id, i); } } }, 'quiet-danger')) : null);
      })),
      many && mode === 'single' ? el('div', { class: 'actions left' }, button(folded ? later('Show the others ({n})', { n: list.length - 1 }) : 'Fold the others away', { id: 'ads-others-' + slot, 'aria-expanded': folded ? 'false' : 'true',
        on: { click: function () { if (folded) state.adOpen[key] = true; else delete state.adOpen[key]; draw(); } } })) : null);
  }
  function adsMode(code, slot, mode) {
    var key = code + '/' + slot;
    state.adModes[key] = mode; draw();
    // shown while it is saved; what the server kept is shown after, saved or not
    return adsChange(code, later(slot === 'videos' ? '{how} for the videos of {airline}. {when}' : '{how} for the pictures of {airline}. {when}', { how: later(labelOf(AD_MODES, mode)), airline: airlineOf(code), when: later(GATE_LATER) }),
      function (mine) { mine[slot].mode = mode; },
      function (ids, l) { return plainObject(l[slot]).mode === mode; })
      .then(function (ok) { delete state.adModes[key]; draw(); return ok; }, function () { delete state.adModes[key]; draw(); return false; });
  }
  function adsMain(code, slot, id, name) {
    return adsChange(code, later('"{name}" is the main ad of {airline}. {when}', { name: name, airline: airlineOf(code), when: later(GATE_LATER) }),
      function (mine) { if (mine[slot].itemIds.indexOf(id) !== -1) mine[slot].primaryId = id; },
      function (ids, l) { return plainObject(l[slot]).primaryId === id; });
  }
  function adsMove(code, slot, id, step, name) {
    var want = null;
    return adsChange(code, later(step < 0 ? 'Moved "{name}" up for {airline}. {when}' : 'Moved "{name}" down for {airline}. {when}', { name: name, airline: airlineOf(code), when: later(GATE_LATER) }),
      function (mine) {
        var l = mine[slot].itemIds, at = l.indexOf(id), to = at + step;
        if (at !== -1 && to >= 0 && to < l.length) { l[at] = l[to]; l[to] = id; }
        want = l.slice();
      },
      function (ids, l) { return sameThing(plainObject(l[slot]).itemIds, want); });
  }
  /** What the server keeps, as this page works with it: the lists of the
   *  airlines, and Every airline under EVERY. */
  function adsOf(d) {
    var out = {}, have = plainObject(d.airlines);
    Object.keys(have).forEach(function (c) { if (c !== EVERY) out[c] = have[c]; });
    if (adIds(d.every).length) out[EVERY] = plainObject(d.every);
    return out;
  }
  /** The ads are one list for every airline, replaced whole: read, change
   *  one. Every airline is sent on its own (every), and only when it is the
   *  one changed: left out, the server keeps it as it is. */
  function adsChange(code, words, edit, kept, line, after) {
    return save({
      line: line || 'ads', record: 'ads', words: words, what: later('The ads of {airline}', { airline: airlineOf(code) }),
      send: function () {
        return read('/api/media-assignments').then(function (d) {
          var all = {}, have = plainObject(d.airlines), from = code === EVERY ? plainObject(d.every) : plainObject(have[code]);
          Object.keys(have).forEach(function (c) { if (c !== EVERY) all[c] = have[c]; });
          var slot = function (name) {
            var s = plainObject(from[name]), out = {};
            Object.keys(s).forEach(function (k) { out[k] = s[k]; });
            out.mode = s.mode || 'rotate';
            out.itemIds = Array.isArray(s.itemIds) ? s.itemIds.slice() : [];
            return out;
          };
          var mine = { videos: slot('videos'), images: slot('images') };
          edit(mine);
          ['videos', 'images'].forEach(function (n) { if (mine[n].itemIds.indexOf(mine[n].primaryId) === -1) mine[n].primaryId = mine[n].itemIds[0] || null; });
          if (code !== EVERY) { all[code] = mine; return { method: 'PUT', path: '/api/media-assignments', body: { airlines: all } }; }
          var every = {};
          ['videos', 'images'].forEach(function (n) { if (mine[n].itemIds.length) every[n] = { mode: mine[n].mode === 'single' ? 'single' : 'rotate', itemIds: mine[n].itemIds, primaryId: mine[n].primaryId }; });
          return { method: 'PUT', path: '/api/media-assignments', body: { airlines: all, every: Object.keys(every).length ? every : null } };
        });
      },
      kept: function (a) {
        var c = plainObject(a.config), l = code === EVERY ? plainObject(c.every) : plainObject(plainObject(c.airlines)[code]);
        return (code === EVERY || !!plainObject(c.airlines)[code]) && kept(adIds(l), l);
      },
      done: function (a) { state.ads = fresher(adsOf(plainObject(a.config))); }, after: after
    });
  }
  function takeOff(code, id, item) {
    question({
      title: item ? later('Take "{name}" off {airline}?', { name: itemCalled(item), airline: airlineOf(code) }) : later('Take it off {airline}?', { airline: airlineOf(code) }), body: 'It stays in the library.', yes: 'Take it off',
      run: function () {
        adsChange(code, later('Taken off the gate screens of {airline}. They drop it within about 5 minutes.', { airline: airlineOf(code) }),
          function (mine) { ['videos', 'images'].forEach(function (n) { mine[n].itemIds = mine[n].itemIds.filter(function (x) { return x !== id; }); }); },
          function (ids) { return ids.indexOf(id) === -1; });
      }
    });
  }
  function adsPanel(code) {
    var chosen = {}, words = '';
    state.lines['ads-add'] = null;
    var have = adIds(state.ads.data[code]);
    var panel = openPanel({
      title: later('Add ads for {airline}', { airline: airlineOf(code) }), wide: true, focus: 'ads-words', typed: function () { return Object.keys(chosen).length > 0; }, draw: function () {
        var items = state.library.data.filter(function (i) { return (i.category || 'ads') === 'ads' && have.indexOf(i.id) === -1 && fold(i.label).indexOf(fold(words)) !== -1; });
        var picked = Object.keys(chosen);
        return [
          searchField({ id: 'ads-words', placeholder: say('Find by name'), 'aria-label': say('Find an ad by name'), value: words }, function (t) { words = t; panel.draw(); }),
          items.length ? el('ul', { class: 'grid' }, items.map(function (i) {
            return el('li', {}, el('label', { class: 'tile-button' + (chosen[i.id] ? ' on' : '') },
              el('input', { type: 'checkbox', id: 'ad-' + i.id, checked: !!chosen[i.id], on: { change: function (e) { if (e.target.checked) chosen[i.id] = i; else delete chosen[i.id]; panel.draw(); } } }),
              thumb(i), el('span', { class: 'thumb-name' }, itemName(i)), el('span', { class: 'thumb-words' }, itemWords(i))));
          })) : el('p', { class: 'quiet' }, say('Nothing to add. Put a picture or a video in the library first.')),
          line('ads-add'),
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.dismiss(); } } }),
            button(picked.length ? later('Add {n}', { n: picked.length }) : 'Add', { id: 'ads-go', disabled: !picked.length, on: { click: go } }, 'primary'))
        ];
      }
    });
    function go() {
      var items = Object.keys(chosen).map(function (k) { return chosen[k]; });
      if (!items.length) return;
      adsChange(code, code === EVERY ? later('Saved for every airline with no ads of its own. {when}', { when: later(GATE_LATER) }) : later('Saved for the gate screens of {airline} at every airport. {when}', { airline: airlineOf(code), when: later(GATE_LATER) }),
        function (mine) { items.forEach(function (i) { var l = mine[i.type === 'video' ? 'videos' : 'images'].itemIds; if (l.indexOf(i.id) === -1) l.push(i.id); }); },
        function (ids) { return items.every(function (i) { return ids.indexOf(i.id) !== -1; }); }, 'ads-add',
        function () { state.lines.ads = state.lines['ads-add']; state.lines['ads-add'] = null; panel.close(); });
    }
  }

  // ── PEOPLE ────────────────────────────────────────────────────────────────
  var ROLE_WORDS = 'Admin: everything. Manager: their airports. User: can only look.';
  var USER_NAME = /^[a-z0-9][a-z0-9._-]{1,31}$/;
  var PASSWORD_REFUSED = {
    'password-short': 'Not saved: the password needs 10 characters or more.',
    'password-long': 'Not saved: the password is too long. 200 characters at most.',
    'password-spaces': 'Not saved: a password cannot start or end with a space.'
  };
  function aRole(role) { return say(role === 'admin' ? 'an Admin' : role === 'operator' ? 'a Manager' : 'a User'); }
  function passwordRefusal(a) { return (a.status === 400 && a.data && PASSWORD_REFUSED[a.data.problem]) || ''; }
  function peopleView() {
    var top = heading('People', 'Who can sign in, and what they may do.', isAdmin());
    if (!isAdmin()) return [top, el('div', { class: 'card' }, el('p', { class: 'quiet' }, notReadLine('the list of people', 403)))];
    if (!ready(state.people)) return [top, waiting(state.people, 'the list of people', loadPeople)];
    var me = state.session.user.name;
    var list = state.people.data.filter(function (u) { return u && u.username; }).sort(function (a, b) { return String(a.username).localeCompare(String(b.username)); });
    return [top, el('div', { class: 'cards single' }, line('people'), el('section', { class: 'card', 'aria-label': say('People') },
      el('div', { class: 'between' }, el('h2', {}, count(list.length, '{n} person', '{n} people')), button('Add a person', { id: 'add-person', on: { click: personPanel } }, 'primary')),
      el('p', { class: 'hint' }, say(ROLE_WORDS)),
      el('ul', { class: 'rows people' }, list.map(function (u) {
        var name = String(u.username), role = String(u.role || ''), mine = name === me, shown = tidy(u.displayName) || name;
        // v24285 — the role as a word, and one Change for the role and the airports
        return el('li', {},
          el('span', { class: 'row-words' }, el('b', {}, shown), el('span', {}, say('Signs in as {name}.', { name: name }) + (mine ? ' ' + say('This is you.') : '')),
            el('span', { class: 'role-word', id: 'role-word-' + name }, roleLabel(role)),
            role === 'operator' ? el('span', { class: 'airports-words', id: 'airports-of-' + name }, airportsWords(u.airports)) : null),
          el('span', { class: 'actions' },
            mine ? null : button('Change', { id: 'role-' + name, 'aria-label': say('Change the role of {name}', { name: shown }), on: { click: function () { rolePanel(name, shown, u); } } }),
            button('New password', { id: 'password-' + name, 'aria-label': mine ? say('A new password for you') : say('A new password for {name}', { name: shown }), on: { click: function () { passwordPanel(name, shown); } } }),
            mine ? null : button('Remove', { id: 'remove-person-' + name, 'aria-label': say('Remove the account of {name}', { name: shown }), on: { click: function () { removePerson(name, shown); } } }, 'quiet-danger')));
      }))))];
  }
  // The server answers these with "done" and nothing else, so the list is
  // read again before this page says so.
  function peopleNow(test) {
    var tries = 0;
    var look = function () {
      return read('/auth/users').then(function (d) {
        var list = Array.isArray(d.users) ? d.users : [];
        if (test(list)) { state.people = fresher(list); return true; }
        return ++tries < 3 ? pause(tuning.againMs).then(look) : false;
      });
    };
    return look();
  }
  // the airports of a Manager, under the word Manager of the row (not said twice)
  function airportsWords(list) {
    var codes = codesOf(list);
    return codes.length ? say(codes.length > 1 ? 'Airports: {airports}.' : 'Airport: {airports}.', { airports: codes.map(place).join(', ') }) : say('No airport yet, so they can change nothing.');
  }
  /** v24285 — the airports a Manager may change, picked in the window of
   *  their role (or of a new person): `list` is changed in place. */
  function airportsPick(list, panel, shown) {
    return el('div', { class: 'ask', id: 'airports-part' }, el('span', { class: 'over' }, say('Airports')),
      list.length ? el('ul', { class: 'rows' }, list.map(function (c) {
        return el('li', {}, el('span', { class: 'row-words' }, el('b', {}, place(c))),
          button('Take off', { id: 'airport-off-' + c, 'aria-label': say('Take {name} off', { name: place(c) }), on: { click: function () { list.splice(list.indexOf(c), 1); panel.draw(); } } }, 'quiet-danger'));
      })) : el('p', { class: 'quiet' }, say('No airport yet, so {name} can change nothing.', { name: shown })),
      el('label', { for: 'airports-find' }, say('Add an airport')),
      finder({ id: 'airports-find', label: 'Add an airport', hint: 'Type a name or code', shown: '', none: 'No airport of ours by that name or code.',
        options: airportChoices(function (c) { return list.indexOf(c) === -1; }),
        pick: function (c) { if (list.indexOf(c) === -1) list.push(c); panel.draw(); } }));
  }
  function lastAdmin(words) { return function (a) { return a.status === 409 ? words : ''; }; }
  var RANK = { viewer: 1, operator: 2, admin: 3 };
  /** v24285 — the role of a person, and the airports of a Manager, in one window. */
  function rolePanel(name, shown, u) {
    var had = String(u.role || ''), hadAirports = codesOf(u.airports), f = { role: had, airports: hadAirports.slice() }, first = JSON.stringify(f);
    state.lines.role = null;
    var press = function () {
      var role = f.role, sent = f.airports.slice(), body = {};
      if (role !== had) body.role = role;
      if (role === 'operator' && sent.slice().sort().join() !== hadAirports.slice().sort().join()) body.airports = sent;
      if (!Object.keys(body).length) { panel.close(); return; }
      // a lower role ends every sign-in they have (the server, at once)
      var lower = RANK[role] < (RANK[had] || 0);
      var words = body.role ? later(lower ? 'Saved: {name} is {role}. They are signed out of every screen, within about a minute, and sign in again as {role}.' : 'Saved: {name} is {role}. It applies from the next thing they do, within about a minute.', { name: shown, role: function () { return aRole(role); } })
        : later(sent.length ? 'Saved: {name} is a Manager of {airports}. It applies from the next thing they do.' : 'Saved: {name} has no airport, so they can change nothing.', { name: shown, airports: allPlaced(sent) });
      save({
        line: 'role', record: 'person:' + name, what: later('The role of {name}', { name: shown }), words: words, why: lastAdmin('Not saved: this is the last Admin, so it has to stay an Admin.'),
        send: function () { return { method: 'PUT', path: '/auth/users/' + encodeURIComponent(name), body: body }; },
        kept: function (a) { return a.success === true && peopleNow(function (l) { return l.some(function (x) { return x.username === name && x.role === role && (!body.airports || sameThing(codesOf(x.airports).slice().sort(), sent.slice().sort())); }); }); },
        after: function () { state.lines.people = state.lines.role; state.lines.role = null; panel.close(); }
      });
    };
    var panel = openPanel({
      title: later('The role of {name}', { name: shown }), focus: 'role-of-' + name + '-0',
      typed: function () { return JSON.stringify(f) !== first; },
      draw: function (layer) {
        return [
          el('div', { class: 'ask' }, el('span', { class: 'over' }, say('Role')),
            choice({ id: 'role-of-' + name, label: later('Role of {name}', { name: shown }), options: ROLES, value: f.role, stack: true, pick: function (v) { f.role = v; panel.draw(); } })),
          el('p', { class: 'hint' }, say(ROLE_WORDS)),
          f.role === 'operator' ? airportsPick(f.airports, layer, shown) : null,
          line('role'),
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.dismiss(); } } }), button('Save', { id: 'save-role', on: { click: press } }, 'primary'))
        ];
      }
    });
  }
  function removePerson(name, shown) {
    question({
      title: later('Remove the account of {name}?', { name: shown }), body: ['They cannot sign in again, and a sign-in they have open stops at once.', 'It cannot be undone here.'], yes: 'Remove them',
      run: function () {
        save({
          line: 'people', record: 'person:' + name, words: later('Removed {name}. If they were signed in, that has stopped.', { name: shown }), busy: 'Removing...', why: lastAdmin('Not saved: this is the last Admin, so it cannot be removed.'),
          send: function () { return { method: 'DELETE', path: '/auth/users/' + encodeURIComponent(name) }; },
          kept: function (a) { return a.success === true && peopleNow(function (l) { return !l.some(function (u) { return u.username === name; }); }); }
        });
      }
    });
  }
  // Enter in a field presses the panel's submit button, as a click: its click
  // stops the form from going anywhere and saves through the one helper.
  // A password is typed here, sent once, and kept nowhere: not in the page's
  // state, not in this browser, not to send again after a sign-in.
  var PASS_LETTERS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function madePassword() {
    var out = '', b = new Uint8Array(1), top = 256 - 256 % PASS_LETTERS.length;
    while (out.length < 16) {
      root.crypto.getRandomValues(b);
      if (b[0] < top) out += PASS_LETTERS.charAt(b[0] % PASS_LETTERS.length);
    }
    return out.replace(/(.{4})(?=.)/g, '$1-');
  }
  function passwordProblem(f) {
    if (f.pass.length < 10) return 'The password needs 10 characters or more.';
    if (f.pass.length > 200) return 'The password is too long. 200 characters at most.';
    if (f.pass !== f.pass.trim()) return 'A password cannot start or end with a space.';
    // the second box is there only while the password is hidden
    if (!f.show && f.pass !== f.again) return 'The two passwords are not the same.';
    return '';
  }
  /** The password, the same again while it is hidden (v24285: once it is
   *  shown, a typing mistake can be seen), Show, and Make one for me. f holds
   *  them while the panel is open. */
  function passwordFields(f, panel, label) {   // label: said already
    var field = function (id, words, key) {
      return el('div', { class: 'ask' }, el('label', { for: id }, words),
        el('input', { type: f.show ? 'text' : 'password', id: id, class: 'field', value: f[key], maxlength: '200', autocomplete: 'new-password', autocapitalize: 'none', spellcheck: 'false', on: { input: function (e) { f[key] = e.target.value; } } }));
    };
    return [
      field('pass-1', label, 'pass'), f.show ? null : field('pass-2', say('The same password again'), 'again'),
      el('p', { class: 'hint' }, say('10 characters or more, with no space at the start or the end.')),
      el('div', { class: 'actions left' },
        button(f.show ? 'Hide' : 'Show', { id: 'pass-show', 'aria-pressed': f.show ? 'true' : 'false', on: { click: function () { f.show = !f.show; panel.draw(); } } }),
        button('Make one for me', { id: 'pass-make', on: { click: function () { f.pass = f.again = madePassword(); f.show = true; panel.draw(); } } }))
    ];
  }
  function forget(f) { f.pass = ''; f.again = ''; f.show = false; }
  function personPanel() {
    var f = { name: '', shown: '', role: 'viewer', airports: [], pass: '', again: '', show: false };
    state.lines.person = null;
    var press = function () {
      var name = tidy(f.name).toLowerCase(), shown = tidy(f.shown).slice(0, 60) || name, role = f.role;
      var taken = ready(state.people) && state.people.data.some(function (u) { return u && u.username === name; });
      var problem = !USER_NAME.test(name) ? 'A user name is 2 to 32 small letters, numbers, dots, dashes or underscores, with no spaces, and starts with a letter or a number.'
        : taken ? 'That user name is taken. Pick another.' : passwordProblem(f);
      if (problem) { note('person', 'bad', problem); return; }
      var secret = f.pass;
      save({
        line: 'person', record: 'person:' + name, what: later('Adding {name}', { name: shown }), keep: false, busy: 'Adding...',
        words: later('Added {name} as {role}. They sign in as {user}.', { name: shown, role: function () { return aRole(role); }, user: name }),
        send: function () {
          var body = { username: name, displayName: shown, role: role, password: secret };
          if (role === 'operator' && f.airports.length) body.airports = f.airports.slice();
          return { method: 'POST', path: '/auth/users', body: body };
        },
        why: function (a) { return a.status === 409 ? 'Not saved: that user name is taken. Pick another.' : passwordRefusal(a); },
        kept: function (a) { return a.success === true && peopleNow(function (l) { return l.some(function (u) { return u.username === name && u.role === role; }); }); },
        after: function () { state.lines.people = state.lines.person; state.lines.person = null; panel.close(); }
      }).then(function () { secret = ''; forget(f); if (layers.indexOf(panel) !== -1) panel.draw(); });
    };
    var panel = openPanel({
      title: 'Add a person', focus: 'person-name', closed: function () { forget(f); },
      typed: function () { return !!(tidy(f.name) || tidy(f.shown) || f.pass || f.again || f.role !== 'viewer' || f.airports.length); },
      draw: function (layer) {
        return el('form', { class: 'stack-form', 'aria-label': say('Add a person'), on: { submit: function (e) { e.preventDefault(); press(); } } },
          el('div', { class: 'ask' }, el('label', { for: 'person-name' }, say('User name')),
            el('input', { type: 'text', id: 'person-name', class: 'field', value: f.name, maxlength: '32', autocomplete: 'off', name: 'username', autocapitalize: 'none', spellcheck: 'false', on: { input: function (e) {
              var t = e.target, at = t.selectionStart, low = t.value.toLowerCase();
              if (low !== t.value) { t.value = low; try { t.setSelectionRange(at, at); } catch (x) {} }
              f.name = low;
            } } }),
            el('p', { class: 'hint' }, say('Small letters and numbers, no spaces.'))),
          el('div', { class: 'ask' }, el('label', { for: 'person-shown' }, say('Name shown on this page')),
            el('input', { type: 'text', id: 'person-shown', class: 'field', value: f.shown, maxlength: '60', autocomplete: 'off', placeholder: say('Gate desk'), on: { input: function (e) { f.shown = e.target.value; } } })),
          el('div', { class: 'ask' }, el('span', { class: 'over' }, say('Role')), choice({ id: 'person-role', label: 'Role', options: ROLES, value: f.role, pick: function (v) { f.role = v; panel.draw(); } })),
          f.role === 'operator' ? airportsPick(f.airports, layer, tidy(f.shown) || tidy(f.name) || say('they')) : null,
          passwordFields(f, layer, say('Password')),
          line('person'),
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.dismiss(); } } }), button('Add', { id: 'save-person', type: 'submit', on: { click: function (e) { if (e && e.preventDefault) e.preventDefault(); press(); } } }, 'primary')));
      }
    });
  }
  /** A new pass from the server, for the person signed in here. */
  function takeToken(token) {
    state.session = { token: token, ends: passEnds(token) || Date.now() + 86400000, user: state.session.user };
    keepSession(state.session);
  }
  function passwordPanel(name, shown) {
    var mine = name === state.session.user.name, f = { pass: '', again: '', show: false };
    state.lines.password = null;
    var press = function () {
      var problem = passwordProblem(f);
      if (problem) { note('password', 'bad', problem); return; }
      var secret = f.pass;
      save({
        line: 'password', record: 'person:' + name, what: mine ? 'Your new password' : later('The new password of {name}', { name: shown }), keep: false,
        words: mine ? 'Saved: your new password works now. Your other sign-ins have ended; this one goes on.' : later('Saved: {name} has a new password. Their other sign-ins end now.', { name: shown }),
        send: function () { return { method: 'PUT', path: '/auth/users/' + encodeURIComponent(name), body: { password: secret } }; },
        why: passwordRefusal,
        kept: function (a) {
          if (a.success !== true) return false;
          // the old pass ended with the old password: this page goes on with the new one
          if (mine) { if (typeof a.token !== 'string' || !passEnds(a.token)) return false; takeToken(a.token); }
          return peopleNow(function (l) { return l.some(function (u) { return u.username === name; }); });
        },
        after: function () { state.lines.people = state.lines.password; state.lines.password = null; panel.close(); }
      }).then(function () { secret = ''; forget(f); if (layers.indexOf(panel) !== -1) panel.draw(); });
    };
    var title = mine ? 'A new password for you' : later('A new password for {name}', { name: shown });
    var panel = openPanel({
      title: title, focus: 'pass-1', closed: function () { forget(f); },
      typed: function () { return !!(f.pass || f.again); },
      draw: function (layer) {
        return el('form', { class: 'stack-form', 'aria-label': ours(title), on: { submit: function (e) { e.preventDefault(); press(); } } },
          el('p', { class: 'quiet' }, say(mine ? 'Your other sign-ins end when it is saved. This one goes on.' : 'Their other sign-ins end when it is saved. Tell them the new password yourself.')),
          passwordFields(f, layer, say('New password')),
          line('password'),
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.dismiss(); } } }), button('Save', { id: 'save-password', type: 'submit', on: { click: function (e) { if (e && e.preventDefault) e.preventDefault(); press(); } } }, 'primary')));
      }
    });
  }

  // ── SIGNING IN AND OUT ────────────────────────────────────────────────────
  var NOT_SENT = 'Not sent: sign in, then press Save again.';
  // Writes what is in the sign-in box in the language of the page; none while
  // someone is signed in. The fields stay the same ones, with what is in them.
  var paintSignIn = null;
  /** `why`: our words, or ''. */
  function showSignIn(why) {
    byId('app').hidden = true;
    byId('layers').hidden = true;
    var name, pass, go, words = why, said = el('p', { id: 'signin-line', role: 'alert' });
    var press = function (e) {
      if (e && e.preventDefault) e.preventDefault();
      var who = name.value.trim(), secret = pass.value;
      if (!who || !secret) { tell('Type your user name and your password.'); return; }
      go.disabled = true; tell('');
      ask('POST', '/auth/login', { username: who, password: secret }).then(function (a) {
        go.disabled = false;
        var user = a.data && a.data.user;
        if (outcome(a.status) !== 'ok' || !a.data || !a.data.token || !user) {
          tell(a.status === 401 ? 'Wrong user name or password.' : a.status === 429 ? 'Too many tries. Wait a minute, then try again.' : a.status === 0 ? 'Cannot reach the server. Check the connection and try again.' : 'Signing in does not work right now. Try again in a minute.');
          pass.value = ''; pass.focus();
          return;
        }
        pass.value = '';
        var again = byId('signin-again');
        if (again && !again.checked && state.resend) { state.resend.changes.forEach(function (c) { report(c, 'bad', NOT_SENT); }); state.resend.changes = []; }
        signedIn({ token: String(a.data.token), ends: passEnds(a.data.token) || Date.now() + 86400000, user: { name: String(user.username || who.toLowerCase()), shown: String(user.displayName || ''), role: String(user.role || ''), airports: codesOf(user.airports) } });
      });
    };
    var tell = function (w) { words = w; said.className = 'line' + (w ? ' bad' : ''); said.textContent = ours(w); };
    name = el('input', { type: 'text', id: 'signin-name', class: 'field', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', value: state.resend ? state.resend.user : '' });
    pass = el('input', { type: 'password', id: 'signin-pass', class: 'field', autocomplete: 'current-password' });
    go = button('Sign in', { type: 'submit', id: 'signin-go' }, 'primary');
    paintSignIn = function () {
      var again = byId('signin-again');
      tell(words); fill(go, say('Sign in'));
      fill(byId('signin'), el('form', { class: 'signin', 'aria-label': say('Sign in'), on: { submit: press } },
        el('div', { class: 'brand' }, el('span', { class: 'brand-mark' }, icon('brand')), el('span', { class: 'brand-word' }, say('Settings'))),
        el('div', { class: 'ask' }, el('label', { for: 'signin-name' }, say('User name')), name),
        el('div', { class: 'ask' }, el('label', { for: 'signin-pass' }, say('Password')), pass),
        el('div', { id: 'signin-again-box' }),
        said, go, backButton('signin-back'), languageSwitch()));
      paintAgain(again);
      doc.title = say('Sign in - Settings');
    };
    paintSignIn();
    byId('signin').hidden = false;
    (state.resend ? pass : name).focus();
  }
  /** Back to the board from the sign-in box: what was not saved before the sign-in ended is asked about first. */
  function backFromSignIn() {
    var left = state.resend && (state.resend.changes.length || lookDrafts() || nameTyped() || tidy(state.setName));
    if (!left) { goToBoard(); return; }
    paintSignIn = function () {
      fill(byId('signin'), el('div', { class: 'signin', role: 'alertdialog', 'aria-labelledby': 'signin-ask' },
        el('h2', { id: 'signin-ask' }, say('Leave without saving?')),
        el('p', {}, say('You were signed out before something was saved. It is lost if you go back to the board now.')),
        button('Stay here', { id: 'signin-stay', on: { click: function () { showSignIn(''); } } }, 'primary'),
        button('Leave without saving', { id: 'signin-leave', on: { click: goToBoard } }),
        languageSwitch()));
      doc.title = say('Sign in - Settings');
    };
    paintSignIn();
    byId('signin-stay').focus();
  }
  /** The tick for the changes that wait, however many came in since. `before`: the tick there was. */
  function paintAgain(before) {
    var box = byId('signin-again-box');
    if (!box) return;
    var n = state.resend ? state.resend.changes.length : 0, was = before || byId('signin-again');
    fill(box, n ? el('label', { class: 'tick', for: 'signin-again' },
      el('input', { type: 'checkbox', id: 'signin-again', checked: was ? was.checked : true }),
      el('span', {}, count(n, 'Send my change again', 'Send my {n} changes again, in order'))) : []);
  }
  function hideSignIn() {
    paintSignIn = null;
    byId('signin').hidden = true; fill(byId('signin'), []);
    byId('app').hidden = false; byId('layers').hidden = false;
  }
  /** A change refused while signed out waits for the sign-in, after the ones before it. */
  function hold(change) {
    if (change.keep === false) { report(change, 'bad', NOT_SENT); return; }
    if (state.resend.changes.indexOf(change) === -1) state.resend.changes.push(change);
    report(change, 'bad', notSavedLine(401));
    paintAgain();
  }
  /** The server no longer takes our pass. The page waits behind the sign-in box. */
  function signedOut(change) {
    if (state.session) {
      state.resend = { user: state.session.user.name, changes: state.resend ? state.resend.changes : [] };
      state.session = null; keepSession(null);
      if (change) hold(change);
      showSignIn(change ? 'You were signed out before the change was saved. Sign in again.' : 'You were signed out. Sign in again.');
      return;
    }
    if (!change) return;
    // signed out by hand: nothing waits for a sign-in
    if (!state.resend) { report(change, 'bad', NOT_SENT); return; }
    hold(change);
  }
  function signedIn(session) {
    var before = state.resend;
    if (before && before.user === session.user.name) {
      state.session = session; state.resend = null; keepSession(session);
      hideSignIn(); buildApp(); loadSection(false); watchAccount();
      // each in the order it was made, after the one before it
      before.changes.reduce(function (p, c) { return p.then(function () { return save(c); }); }, Promise.resolve());
      return;
    }
    closeAll();
    var airport = state.airport, section = state.section;
    state = fresh(); state.airport = airport; state.section = section; state.session = session;
    keepSession(session);
    if (before) before.changes.forEach(function (c) { state.lines[HOMES[c.line] || c.line] = { kind: 'bad', words: 'Not sent: someone else signed in. Sign in, then press Save again.' }; });
    hideSignIn(); buildApp(); loadSection(false); draw(); watchAccount();
  }

  // ── ONCE A MINUTE: DOES THIS SIGN-IN STILL STAND? ─────────────────────────
  // The server ends a sign-in at once when the person is removed or given a
  // lower role (accountOf, workers/fids-proxy.js). Any answer of 401 signs
  // this page out (ask), but a page left open asks nothing; so while someone
  // is signed in, and the page is in view, it asks who they are once a minute:
  // one small read, and nothing at all while signed out. A role or airports
  // changed by an Admin show here from that answer on.
  function watchAccount() {
    if (checkTimer) { root.clearTimeout(checkTimer); checkTimer = null; }
    if (!state.session) return;
    checkTimer = root.setTimeout(function () { checkTimer = null; checkAccount(); watchAccount(); }, tuning.checkMs);
    // (a timer that waits must not keep a test run open; a browser has no unref)
    if (checkTimer && typeof checkTimer.unref === 'function') checkTimer.unref();
  }
  var checkTimer = null, checkedAt = 0;
  function checkAccount() {
    if (!state.session || (doc && doc.hidden)) return Promise.resolve(false);
    var asked = state.session;
    checkedAt = Date.now();
    return ask('GET', '/api/me').then(function (a) {
      if (a.status !== 200 || !a.data || typeof a.data !== 'object' || state.session !== asked) return false;
      var u = asked.user, role = String(a.data.role || ''), airports = codesOf(a.data.airports);
      if (!labelOf(ROLES, role)) return false;
      if (role === u.role && sameThing(airports, codesOf(u.airports))) return true;
      // what the server says now, from the next thing drawn on
      asked.user = { name: u.name, shown: u.shown, role: role, airports: airports };
      keepSession(asked);
      redrawForAccount();
      return true;
    });
  }
  /** The role or the airports changed: draw again. Choices not saved that can no longer be saved here go. */
  function redrawForAccount() {
    if (!canHere()) { state.drafts = {}; state.nameDraft = null; state.setName = ''; state.rows = freshRows(); }
    closeAll(); buildApp(); loadSection(true);
  }
  /** Back to the sign-in box with nothing kept: by hand, or from another tab. */
  function leave(why, keepStorage) {
    var airport = state.airport, section = state.section;
    closeAll();
    if (!keepStorage) keepSession(null);
    state = fresh(); state.airport = airport; state.section = section;
    fill(byId('app'), []);
    showSignIn(why || '');
  }
  function signOut() {
    if (!unsaved()) { leave(''); return; }
    question({ title: 'Sign out without saving?', plain: true, body: 'You picked or typed something and did not save it. It is lost if you sign out now.', no: 'Stay here', yes: 'Sign out', run: function () { leave(''); } });
  }
  /** Another tab of this browser signed out, or someone else signed in there. */
  function otherTab(e) {
    if (e.key !== SESSION_KEY && e.key !== null) return;
    if (!state.session) return;
    var next = readSession();
    // the same person with a new pass (a new password, in that tab): use it;
    // and when that tab found a new role or new airports, draw them here too
    if (next && next.user.name === state.session.user.name) {
      var was = state.session.user;
      state.session = next;
      if (next.user.role !== was.role || !sameThing(codesOf(next.user.airports), codesOf(was.airports))) redrawForAccount();
      return;
    }
    leave(next ? 'Someone else signed in on this browser, in another tab. Sign in again.' : 'You signed out in another tab.', true);
  }

  // ── START ─────────────────────────────────────────────────────────────────
  function start() {
    doc = root.document;
    pageLang = firstLanguage(); markLanguage();
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') pressedEsc(e);
    }, true);
    doc.addEventListener('pointerdown', function (e) {
      var top = layers[layers.length - 1];
      if (top && !top.modal && top.within && !top.within.contains(e.target)) closeLayer(top);
    });
    root.addEventListener('popstate', wentBack);
    root.addEventListener('storage', otherTab);
    root.addEventListener('beforeunload', function (e) { if (!leaving && state.session && unsaved()) { e.preventDefault(); e.returnValue = ''; } });
    doc.addEventListener('visibilitychange', function () {
      // back in view after a minute or more: ask the server first
      if (!doc.hidden && state.session && Date.now() - checkedAt >= tuning.checkMs) checkAccount();
      if (doc.hidden || !state.session || layers.length || unsaved()) return;
      var box = state.section === 'screens' ? state.screens : state.section === 'people' ? state.people : state.section === 'media' ? state.library : state.config[state.airport];
      if (box && box.at && Date.now() - box.at > 120000) loadSection(true);
    });
    try {
      var kept = String(root.localStorage.getItem(AIRPORT_KEY) || '');
      if (airportName(kept)) state.airport = kept;
    } catch (e) {}
    // a link on a board names the airport of that board (?ap=): it is the one
    // chosen here, and remembered as if picked. Then it leaves the address, so
    // a reload keeps the airport picked since.
    try {
      var asked = /[?&]ap=([A-Za-z0-9]{3,4})(?:&|$)/.exec(String(root.location.search || ''));
      // the code goes on from the list above, never the text of the address
      var ours = asked && AIRPORTS.filter(function (a) { return a[0] === asked[1].toUpperCase(); })[0];
      if (ours) {
        state.airport = ours[0];
        root.localStorage.setItem(AIRPORT_KEY, state.airport);
      }
      // v24278 — and which board it is (?from=), with its gate, kept for this tab
      var from = /[?&]from=([a-z]{1,10})(?:&|$)/.exec(String(root.location.search || ''));
      if (from && Object.prototype.hasOwnProperty.call(BOARD_PAGES, from[1])) {
        var gate = /[?&]gate=([A-Za-z0-9]{1,5})(?:&|$)/.exec(String(root.location.search || ''));
        gate = gate ? gate[1].toUpperCase() : '';
        root.sessionStorage.setItem(FROM_KEY, JSON.stringify({ from: from[1], gate: GATE.test(gate) ? gate : '', ap: ours ? ours[0] : '' }));
      }
      if (asked || from) root.history.replaceState(root.history.state, '', String(root.location.pathname || '/') + String(root.location.hash || ''));
    } catch (e) {}
    var hash = String((root.location && root.location.hash) || '').slice(1);
    if (sectionOf(hash)) state.section = hash;
    state.session = readSession();
    if (!state.session) { keepSession(null); showSignIn(''); return; }
    hideSignIn(); buildApp(); loadSection(false); draw(); watchAccount();
    // a sign-in kept from an earlier visit: the role and airports it holds
    // may be older than the account, so ask once now too
    checkAccount();
  }

  // what these give may be said later (later()): the tests read it said
  function inWords(give) { return function () { return ours(give.apply(null, arguments)); }; }
  return {
    start: start, tuning: tuning,
    lists: {
      AIRPORTS: AIRPORTS, THEMES: THEMES, FONTS: FONTS, ROW_SIZES: ROW_SIZES, VIDEO_EVERY: VIDEO_EVERY, LOGO_SIZES: LOGO_SIZES, WEATHER_ICONS: WEATHER_ICONS, FLOORS: FLOORS, AIRLINE_COLUMN: AIRLINE_COLUMN,
      SCREEN_BOARDS: SCREEN_BOARDS, SCREEN_LANGS: SCREEN_LANGS, SCREEN_VIEWS: SCREEN_VIEWS, SCREEN_TURNS: SCREEN_TURNS, SCREEN_BLOCKS: SCREEN_BLOCKS, BELT: BELT, ROLES: ROLES, MEDIA_KINDS: MEDIA_KINDS, UPLOAD_KINDS: UPLOAD_KINDS, LIMITS: LIMITS, SCREEN_CODE: SCREEN_CODE, GATE: GATE,
      COLOUR_KEYS: COLOUR_KEYS, COLOUR_PARTS: COLOUR_PARTS, AIRLINES: AIRLINES, AD_MODES: AD_MODES, AD_SECONDS: AD_SECONDS, AD_CITIES_MOST: AD_CITIES_MOST, TICKER_MESSAGES: TICKER_MESSAGES, DAY_NIGHT_LOOKS: DAY_NIGHT_LOOKS,
      BOARD_LANGS: BOARD_LANGS, QUEBEC: QUEBEC, ENGLISH_SPANISH: ENGLISH_SPANISH, SERVER_SAYS: SERVER_SAYS, SERVER_WHATS: SERVER_WHATS,
      SCREEN_BGS: SCREEN_BGS, SCREEN_BG_PICS_MAX: SCREEN_BG_PICS_MAX,
      SCREEN_FLIGHTS: SCREEN_FLIGHTS, SCREEN_REGIONS: SCREEN_REGIONS, TRAFFIC_AIRPORTS: TRAFFIC_AIRPORTS, STOCK_KINDS: STOCK_KINDS, AD_FITS: AD_FITS, AD_PLACES: AD_PLACES
    },
    words: { say: say, languages: LANGUAGES, savedLine: savedLine, notSavedLine: inWords(notSavedLine), outcome: outcome, place: place, dockLists: dockLists, screenProblem: inWords(screenProblem), choicesProblem: inWords(choicesProblem), choicesWords: choicesWords, fileProblem: inWords(fileProblem), fileTypes: fileTypes, fileWords: fileWords, youtubeId: youtubeId, youtubeRef: youtubeRef, adSeconds: adSeconds, adCities: adCities, playWords: playWords, PASSWORD_REFUSED: PASSWORD_REFUSED, USER_NAME: USER_NAME, madePassword: madePassword, NOT_SENT: NOT_SENT, usualLangs: usualLangs, langsOf: langsOf, langsProblem: inWords(langsProblem) },
    colours: { readable: readable, contrast: contrast },
    addresses: { API: API, PICTURES: PICTURES, BOARDS: BOARDS }
  };
});
