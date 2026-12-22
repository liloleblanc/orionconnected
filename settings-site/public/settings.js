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

  // The old staff menu lives on the boards. While settings move here, staff
  // open it from this page on a departures board of the airport picked, with
  // login in the address: the board opens its own sign-in box (the sign-in of
  // this page does not carry over to the boards).
  function oldMenuAddress(code) { return BOARDS + 'fids?ap=' + encodeURIComponent(code) + '&login'; }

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

  // Orlando draws its own bottom of the board whatever is chosen (fids-earth.js).
  var OWN_FLOOR = { MCO: true };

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
    { group: 'Bricolage Grotesque', items: [
      { value: 'bricolage', label: 'Bricolage Grotesque (the usual)', family: "'Bricolage Grotesque'" },
      { value: 'bricolage-semicond', label: 'Bricolage, a little narrower', family: "'Bricolage Grotesque SemiCond'" },
      { value: 'bricolage-cond', label: 'Bricolage, narrow', family: "'Bricolage Grotesque Cond'" }] },
    { group: 'Possibility', items: [
      { value: 'possibility', label: 'Possibility', family: "'Bricolage Grotesque'", notDrawn: true }] },
    { group: 'AC Nord Display', items: [
      { value: 'ac-nord-display', label: 'AC Nord Display', family: "'AC Nord Display'" },
      { value: 'ac-nord-display-regular', label: 'AC Nord Display, regular', family: "'AC Nord Display Regular'" },
      { value: 'ac-nord-display-medium', label: 'AC Nord Display, medium', family: "'AC Nord Display Medium'" },
      { value: 'ac-nord-display-bold', label: 'AC Nord Display, bold', family: "'AC Nord Display Bold'" },
      { value: 'ac-nord-display-heavy', label: 'AC Nord Display, heavy', family: "'AC Nord Display Heavy'" }] },
    { group: 'AC Nord Text', items: [
      { value: 'ac-nord-text', label: 'AC Nord Text', family: "'AC Nord Text'" },
      { value: 'ac-nord-text-light', label: 'AC Nord Text, light', family: "'AC Nord Text Light'" },
      { value: 'ac-nord-text-regular', label: 'AC Nord Text, regular', family: "'AC Nord Text Regular'" },
      { value: 'ac-nord-text-italic', label: 'AC Nord Text, italic', family: "'AC Nord Text Italic'" },
      { value: 'ac-nord-text-medium', label: 'AC Nord Text, medium', family: "'AC Nord Text Medium'" },
      { value: 'ac-nord-text-bold', label: 'AC Nord Text, bold', family: "'AC Nord Text Bold'" },
      { value: 'ac-nord-text-heavy', label: 'AC Nord Text, heavy', family: "'AC Nord Text Heavy'" }] },
    { group: 'Cabinet Grotesk', items: [
      { value: 'cabinet', label: 'Cabinet Grotesk', family: "'Cabinet Grotesk'" },
      { value: 'cabinet-light', label: 'Cabinet Grotesk, light', family: "'Cabinet Grotesk Light'" },
      { value: 'cabinet-medium', label: 'Cabinet Grotesk, medium', family: "'Cabinet Grotesk Medium'" },
      { value: 'cabinet-bold', label: 'Cabinet Grotesk, bold', family: "'Cabinet Grotesk Bold'" },
      { value: 'cabinet-extrabold', label: 'Cabinet Grotesk, extra bold', family: "'Cabinet Grotesk Extrabold'" },
      { value: 'cabinet-black', label: 'Cabinet Grotesk, black', family: "'Cabinet Grotesk Black'" }] }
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
    { value: 'checkin', label: 'Check-in' }   // v24278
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
  var SCREEN_TURNS = [
    { value: '', label: 'As the TV is set' },
    { value: 'up', label: 'Upright, turned by the TV' },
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
  // a size.
  var SCREEN_BGS = [
    { value: '', label: 'As the TV has it' },
    { value: 'photo', label: 'City photo' },
    { value: 'airline', label: 'Airline scenes' },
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
  // What an upload can be for: each kind of the library (v24247). Ads and
  // airport logos are used on this page; airline logos and backgrounds are
  // picked in the old staff menu on a board. Pictures only, but for an ad.
  var UPLOAD_KINDS = [
    { value: 'ads', label: 'A gate screen ad' },
    { value: 'airport-logo', label: 'An airport logo' },
    { value: 'airline-logo', label: 'An airline logo' },
    { value: 'background', label: 'A background' }
  ];
  var UPLOADED_WORDS = {
    ads: 'Pick an airline above to play it.',
    'airport-logo': 'Pick it under Airport, Airport logo.',
    'airline-logo': 'It can be picked in the old staff menu on a board.',
    background: 'It can be picked in the old staff menu on a board.'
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
  function fileWords(kind) {
    var most = kind === 'logo' ? LIMITS.logo : LIMITS.image;
    if (kind === 'ads') return say('Pictures: PNG, JPEG, WebP or GIF, {most} MB at most. Videos: MP4 or WebM, {video} MB at most.', { most: most, video: LIMITS.video });
    var plainSvg = ' ' + say('An SVG must be a plain drawing: no script, and no link to another file.');
    if (/logo$/.test(kind) && most > LIMITS.svg) return say('A PNG, JPEG, WebP or GIF picture, {most} MB at most, or an SVG, {svg} MB at most.', { most: most, svg: LIMITS.svg }) + plainSvg;
    if (/logo$/.test(kind)) return say('A PNG, JPEG, WebP, GIF or SVG picture, {most} MB at most.', { most: most }) + plainSvg;
    return say('A PNG, JPEG, WebP or GIF picture, {most} MB at most.', { most: most });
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

  // Codes a screen shows: six characters, never I, O, 0 or 1.
  var SCREEN_CODE = /^[A-HJ-NP-Z2-9]{6}$/;
  var GATE = /^[A-Z]?[0-9]{1,3}[A-Z]?$/;
  var BELT = /^[A-Z0-9]{1,3}(-[A-Z0-9]{1,3})?$/;
  var HEX = /^#[0-9a-f]{6}$/i;

  // ── WORDS ─────────────────────────────────────────────────────────────────
  var SOON = 'Screens change within 2 minutes.';
  var TABLE_BOARDS = 'the departures and arrivals boards';
  var BAGGAGE_TOO = 'departures, arrivals and baggage';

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
    for (var i = 0; i < AIRLINES.length; i++) if (AIRLINES[i][0] === code) return AIRLINES[i][1] + ' (' + code + ')';
    return String(code || '');
  }
  /** The label of a value as it is in its list (English), or ''. */
  function labelOf(list, value) {
    for (var i = 0; i < list.length; i++) if (list[i].value === value) return list[i].label;
    return '';
  }
  function sayLabel(list, value) { return say(labelOf(list, value)); }
  function fontLabel(key) {
    if (!key) return sayLabel(FONTS[0].items, 'bricolage');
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
      allSets: false, filter: { kind: 'ads', words: '', shown: 24 }, airline: '', roleDrafts: {}, adModes: {},
      screenOpen: {}, screenDrafts: {}, designs: {},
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
  function loadConfig(again) { var c = state.airport; load(state.config, c, function () { return readAirport(c); }, again); }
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
    load(state, 'ads', function () { return read('/api/media-assignments').then(function (d) { return plainObject(d.airlines); }); }, again);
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
  var HOMES = { screen: 'screens', item: 'library', playback: 'library', flights: 'library', file: 'library', youtube: 'library', 'ads-add': 'ads', 'drop-set': 'colours', many: 'font', person: 'people', password: 'people', airports: 'people' };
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
    var close = el('button', { type: 'button', class: 'x', on: { click: function () { closeLayer(layer); } } }, icon('close'));
    var box = el('div', { class: 'panel' + (o.wide ? ' wide' : '') + (o.small ? ' small' : ''), role: o.small ? 'alertdialog' : 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
      el('div', { class: 'panel-head' }, title, close), body);
    layer.node = el('div', { class: 'shade', on: { pointerdown: function (e) { if (e.target === layer.node) closeAll(); } } }, box);
    layer.closed = o.closed;
    // something filled in and not saved: leaving the page asks first (unsaved)
    layer.typed = o.typed;
    layer.draw = function () {
      fill(title, ours(o.title)); close.setAttribute('aria-label', say('Close'));
      keepPlace(function () { fill(body, o.draw(layer)); });
    };
    layer.close = function () { closeLayer(layer); };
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
          el('a', { id: 'old-menu-top', class: 'old-menu', href: oldMenuAddress(state.airport), target: '_blank', rel: 'noopener noreferrer', title: say('Opens a departures board of {airport} in a new tab, where you sign in again', { airport: place(state.airport) }) }, say('Old staff menu')),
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
      el('ul', { class: navLayer ? 'open' : '' }, SECTIONS.map(function (s) {
        var on = s.id === state.section;
        return el('li', {}, el('button', {
          type: 'button', id: 'nav-' + s.id, class: on ? 'on' : '', 'aria-current': on ? 'page' : null,
          on: { click: function () { goTo(s.id); } }
        }, el('span', { class: 'tile' }, icon(s.id)), el('span', { class: 'nav-words' }, el('b', {}, say(s.label)), el('span', {}, say(s.sub)))));
      }).concat(el('li', { class: 'nav-old' },
        el('p', { id: 'old-menu-note' }, say('Some choices still live in the old staff menu on the boards while things move.')),
        el('p', {}, sayWith('{link} on a board of {airport}. You sign in again there.', {
          link: el('a', { id: 'old-menu', href: oldMenuAddress(state.airport), target: '_blank', rel: 'noopener noreferrer' }, say('Open the old staff menu')),
          airport: place(state.airport)
        })))))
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
    if (!sectionOf(id)) return;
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
    return airportUnsaved() || Object.keys(state.roleDrafts).length > 0 || layers.some(function (l) { return !!(l.typed && l.typed()); });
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
    if (state.session && closeAll()) { e.preventDefault(); e.stopPropagation(); return; }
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

  /** `may`: what the person signed in may do here; `who`: who can, when they
   *  cannot. The title, the words and who are our words. */
  function heading(title, words, may, who) {
    return [
      el('h1', {}, ours(title)),
      words ? el('p', { class: 'lede' }, ours(words)) : null,
      may ? null : lookOnly(who || 'an Admin')
    ];
  }
  /** The one line that says why nothing here can be changed. */
  function lookOnly(who) {
    var u = state.session.user, mine = myAirports(), manager = u.role === 'operator';
    var as = { role: aRole(u.role), airports: mine.map(place).join(', ') };
    return el('p', { class: 'notice' }, say('You can look here, but not change anything: only {who} can.', { who: ours(who) }) + ' ' +
      (!manager ? say('You are signed in as {role}.', as) : mine.length ? say('You are signed in as {role} of {airports}.', as) : say('You are signed in as {role}, with no airport yet.', as)) +
      (manager ? ' ' + say('On a screen you are signed in on, you can still change its gate and the status of a flight.') : ''));
  }
  function managerOf(code) { return later('an Admin, or a Manager of {airport},', { airport: placed(code) }); }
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
    font: function (cfg) { return cfg.font ? String(cfg.font) : 'bricolage'; },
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
      if (state.airport !== code) return;
      // A newer pick made while this one was being sent stays a draft.
      fields.forEach(function (f) { if (f in state.drafts && sameThing(state.drafts[f], LOOK[f](stored()))) delete state.drafts[f]; });
    };
    return save(change);
  }
  /** Save and Put it back, only while there is something to save. `back`: what else goes back. */
  function saveBar(key, fields, press, back) {
    return el('div', { class: 'save' },
      canHere() && isDraft(fields) ? el('div', { class: 'actions left' },
        button('Save', { id: 'save-' + key, on: { click: press } }, 'primary'),
        button('Put it back', { id: 'back-' + key, on: { click: function () { dropDraft(fields); state.lines[key] = null; if (back) back(); draw(); } } }),
        el('span', { class: 'not-yet' }, say('Not saved yet'))) : null,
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
      ? 'Pick something, see it in the sample, then press Save. Nothing changes on a TV before that.'
      : later('How the boards at {airport} are set.', { airport: placed(state.airport) }), canHere(), managerOf(state.airport));
    if (!ready(box)) return [top, waiting(box, later('the look of {airport}', { airport: placed(state.airport) }), loadConfig)];
    return [top, el('div', { class: 'look' },
      el('div', { class: 'sample-side', id: 'sample-side' }, sampleCard()),
      el('div', { class: 'cards' },
        coloursCard(), nightCard(), fontCard(), langsCard(),
        simpleCard({ key: 'size', title: 'Row size', boards: 'departures and arrivals', field: 'logoSize', options: ROW_SIZES, hint: 'Bigger rows are easier to read from far away, and fewer flights fit.' }),
        simpleCard({ key: 'numbers', title: 'Flight numbers', boards: BAGGAGE_TOO, field: 'hideAirlinePrefix', options: FLIGHT_NUMBERS, where: 'the departures, arrivals and baggage boards' }),
        simpleCard({ key: 'airline', title: 'Airline column', boards: BAGGAGE_TOO, field: 'airlineStyle', options: AIRLINE_COLUMN, where: 'the departures, arrivals and baggage boards' }),
        simpleCard({ key: 'weather', title: 'Weather column', boards: 'departures and arrivals', field: 'hideWeather', options: WEATHER_COLUMN }),
        simpleCard({
          key: 'icons', title: 'Weather icons', boards: 'gate screens, departures and arrivals', field: 'wxIcons', options: WEATHER_ICONS, where: 'the gate, departures and arrivals boards',
          hint: 'Day and night is Colour by day and Solid at night. Gate screens show the difference; on departures and arrivals only Classic looks different.'
        }),
        OWN_FLOOR[state.airport]
          ? card('Bottom of the board', '', [el('p', { class: 'quiet' }, say('{airport} has a bottom of its own, so there is nothing to choose.', { airport: here }))])
          : simpleCard({ key: 'floor', title: 'Bottom of the board', boards: 'departures and arrivals', field: 'floor', options: FLOORS, hint: 'Earth, now is the planet as it is at this minute, with today\'s flights. Classic is the earlier picture.' }),
        tickerCard()))];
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
    return card('Night look', 'departures and arrivals', [
      choice({ id: 'night-on', label: 'Night look', options: DAY_NIGHT_ON, value: dn.enabled, disabled: !admin, stack: true, pick: function (v) { part('enabled', v); } }),
      dn.enabled ? [
        el('h3', {}, say('By day')),
        choice({ id: 'day-look', label: 'Look by day', options: nightLooks(dn.day), value: dn.day, disabled: !admin, pick: function (v) { part('day', v); } }),
        clock('dayStart', 'day-start', say('Day starts at')),
        el('h3', {}, say('By night')),
        choice({ id: 'night-look', label: 'Look by night', options: nightLooks(dn.night), value: dn.night, disabled: !admin, pick: function (v) { part('night', v); } }),
        clock('nightStart', 'night-start', say('Night starts at')),
        el('p', { class: 'hint' }, say('The times are the time at {airport}, whatever the clock of the TV says. The boards switch within a minute.', { airport: place(state.airport) })),
        dn.day === 'custom' || dn.night === 'custom' ? el('p', { class: 'hint' }, say('Your own colours here are the ones {airport} had before, not a pick made in Colours.', { airport: place(state.airport) })) : null,
        dn.dayStart === dn.nightStart ? el('p', { class: 'hint strong' }, say('The day and the night start at the same time. Change one of them.')) : null
      ] : el('p', { class: 'hint' }, say('The boards keep the look chosen in Colours, day and night.')),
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
    return card('Messages on the scrolling bar', 'departures and arrivals', [
      el('ul', { class: 'ticks one' }, TICKER_MESSAGES.map(function (m) {
        return el('li', {}, el('label', {},
          el('input', { type: 'checkbox', id: 'tick-msg-' + m.value, checked: on.indexOf(m.value) !== -1, disabled: !admin, on: { change: function (e) { tick(m.value, !!e.target.checked); } } }),
          el('span', {}, el('b', {}, say(m.label)), m.more ? el('span', {}, say(m.more)) : null)));
      })),
      el('p', { class: 'hint' }, on.length ? count(on.length, '{n} message ticked.', '{n} messages ticked.') : say('None ticked: the bar shows the usual lines only.')),
      el('p', { class: 'hint' }, say('Each message is written in all nine languages of the boards. A board shows it in its own languages, before the usual lines. Gate and baggage screens do not show these messages.')),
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
      on.length ? null : el('p', { class: 'hint' }, say('None picked: these are the usual languages of {airport}.', { airport: place(code) })),
      quebec ? el('p', { class: 'hint strong' }, say('{airport} is in Québec: French is always one of the two languages, and comes first.', { airport: place(code) })) : null,
      el('p', { class: 'hint' }, say('A TV with its own languages (its Choices in the Screens list) keeps them, and the address of a board can still set them. A board where staff picked languages in the menu on that board keeps those too.')),
      el('p', { class: 'hint' }, say('A TV playing a Display Studio design shows the TV\'s own languages, or else those of the design.')),
      el('p', { class: 'hint' }, say('Phones show one language: the phone\'s own, or the one its passenger picks.')),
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
  function fontCard() {
    var font = now('font');
    return card('Font', 'every board (departures, arrivals, gates and baggage)', [
      fontMenu('font', font, !canHere(), function (v) { pickLook('font', v, 'font'); }),
      saveBar('font', ['font'], function () { saveLook('font', ['font'], 'every screen'); }),
      isAdmin() ? el('div', { class: 'actions left' }, button('The same font at other airports', { id: 'many-fonts', on: { click: openFonts } })) : null
    ], 'card-font');
  }

  /** One font for many airports, with the way back. */
  function openFonts() {
    var chosen = {}, font = now('font');
    if (!fontItem(font)) font = 'bricolage';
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
      f && f.notDrawn ? el('p', { class: 'hint strong' }, say('Possibility cannot be drawn on this page. The boards have it.')) : null,
      f ? null : el('p', { class: 'hint strong' }, say('The font stored now is not one this page can draw.')),
      // v24242 — the drawing is in the language of this page whatever the
      // languages of the boards; a pick not saved yet is shown on a board through the link (?langs=)
      'langs' in state.drafts ? el('p', { id: 'sample-langs', class: 'hint strong' }, say('The languages you picked are not drawn here. The link below shows them on a board.')) : null,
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
  // everyone else looks. Which design a TV plays is chosen on its line under
  // Screens. Nothing here saves.
  function studioAddress(code) { return BOARDS + 'studio/?ap=' + encodeURIComponent(code) + '&from=settings'; }
  function designView() {
    var code = state.airport;
    return [el('h1', {}, say('Design')),
      el('p', { class: 'lede' }, say('Make your own screen: what it says, its pictures and its colours.')),
      el('div', { class: 'cards single' },
        card('Display Studio', null, [
          el('p', {}, say('Make a flight list, a gate screen, a baggage belt screen or a check-in screen for {airport}, and put it on a TV. Your designs are kept there.', { airport: place(code) })),
          el('p', {}, say('To change which TV shows a design, or to go back to the board of the airport, open Screens here and press Choices beside the TV.')),
          el('p', { class: 'hint' }, el('a', { id: 'open-studio', href: studioAddress(code), target: '_blank', rel: 'noopener noreferrer' }, say('Open the Display Studio in a new tab')))
        ], 'card-open-studio'))];
  }

  // ── AIRPORT ───────────────────────────────────────────────────────────────
  function airportView() {
    var code = state.airport, box = state.config[code];
    var top = heading(later('Airport: {airport}', { airport: placed(code) }), 'Its name and logo on the boards, and whether it is in dry dock.', canChange(code), managerOf(code));
    return [top, el('div', { class: 'cards single' },
      ready(box) ? [nameCard(), logoCard()] : waiting(box, later('the settings of {airport}', { airport: placed(code) }), loadConfig),
      dockCard())];
  }
  function nameCard() {
    var code = state.airport, kept = tidy(stored().displayName), hasLogo = !!logoUrl(), field;
    var press = function () {
      var name = tidy(field.value).slice(0, 60);
      if (name === kept) { note('name', '', ''); return; }
      save(airportChange('name', code, { displayName: name }, boardsAt(TABLE_BOARDS, code), {
        words: hasLogo ? later('Saved for {airport}. The boards show the logo instead of the name for as long as there is a logo.', { airport: placed(code) }) : '',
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
      el('p', { class: 'hint' }, hasLogo ? say('Not on the boards now: they show the logo below instead of the name.') : say('Under the airport code at the top of the board. Leave it empty for the usual name.')),
      line('name')
    ]);
  }
  function logoUrl() { var l = plainObject(stored().logo); return typeof l.url === 'string' ? l.url : ''; }
  function logoCard() {
    var code = state.airport, url = logoUrl(), shown = pictureUrl(url), admin = canChange(code);
    return card('Airport logo', 'departures and arrivals', [
      el('p', { class: 'hint' }, say('At the top of the board, on white. The colours of the band come from it.')),
      el('div', { class: 'logo-now' }, shown ? picture(shown, say('The logo of {airport}', { airport: place(code) })) : el('span', { class: 'quiet' }, url ? say('There is a logo, kept somewhere this page cannot show.') : say('No logo. The boards show the airport code and its name.'))),
      admin ? el('div', { class: 'actions left' },
        button('Pick from the library', { id: 'logo-pick', on: { click: function () { pickLogo(code); } } }),
        uploadButton('logo-file', 'Upload a logo', fileTypes('logo'), function (file) { uploadLogo(code, file); }),
        url ? button('Remove the logo', { id: 'logo-remove', on: { click: function () { removeLogo(code); } } }, 'quiet-danger') : null) : null,
      admin ? el('p', { class: 'hint', id: 'logo-file-words' }, fileWords('logo')) : null,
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
    var change = airportChange('logo-size', code, {}, boardsAt('the departures, arrivals, baggage, check-in and air traffic boards', code));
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
      line: 'logo', record: 'airport:' + code, airport: code, where: boardsAt(TABLE_BOARDS, code), busy: 'Uploading... Keep this page open.',
      send: function () { return { method: 'POST', path: '/api/airport-config/' + code + '/logo', raw: file, type: file.type }; },
      kept: function (a) { var l = plainObject(plainObject(a.config).logo); return !!l.url && l.url !== before; },
      // v24247 — the file goes into the library too, with the airport logos
      done: function (a) { takeConfig(code, a.config); if (plainObject(a.library).items) takeLibrary(a); },
      told: function (a) { return plainObject(a.item).id ? ['ok', function () { return savedLine(ours(boardsAt(TABLE_BOARDS, code))) + ' ' + say('It is in the library too, with the airport logos.'); }] : null; }
    });
  }
  function removeLogo(code) {
    question({
      title: later('Remove the logo of {airport}?', { airport: named(code) }), body: ['The boards go back to the airport code and its name.', 'The band at the top goes back to the airport\'s usual layout.'], yes: 'Remove the logo',
      run: function () { save(airportChange('logo', code, { logo: null }, boardsAt(TABLE_BOARDS, code), { words: later('Removed from the departures and arrivals boards at {airport}. {when}', { airport: placed(code), when: later(SOON) }) })); }
    });
  }
  /** The logo kept as it is (its place and size in the band), with this picture. */
  function pickedLogo(code, item) {
    var change = airportChange('logo', code, {}, boardsAt(TABLE_BOARDS, code));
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
      el('p', { class: 'hint' }, say('An airport in dry dock is left out of the airport lists and the tours. Its TVs in the Screens list show other airports until it is back. Its boards still open from their own address.')),
      el('p', { class: 'big-line' }, say(mine ? '{airport} is in dry dock.' : byItself ? '{airport} is off the air by itself: its flight list does not answer.' : '{airport} is in service.', { airport: place(code) })),
      // a Manager of this airport changes its name and logo above, not this
      !isAdmin() && canChange(code) ? el('p', { class: 'hint' }, say('Only an Admin can put an airport in dry dock or take it out.')) : null,
      isAdmin() ? el('div', { class: 'actions left' }, mine
        ? button(later('Take {airport} out of dry dock', { airport: named(code) }), { id: 'undock', on: { click: function () { dock(code, false); } } }, 'primary')
        : button(later('Put {airport} in dry dock', { airport: named(code) }), { id: 'dock', on: { click: function () {
          question({
            title: later('Put {airport} in dry dock?', { airport: named(code) }), yes: 'Put it in dry dock',
            body: [later('It leaves the airport lists and the tours. The TVs in the Screens list at {airport} show other airports instead.', { airport: placed(code) }), 'You can take it out again here.'],
            run: function () { dock(code, true); }
          });
        } } }, 'quiet-danger')) : null,
      line('dock'),
      group('In dry dock', lists.staff, function (c) { return c === code ? null : button('Take out', { id: 'undock-' + c, 'aria-label': say('Take {airport} out of dry dock', { airport: place(c) }), on: { click: function () { dock(c, false); } } }); }),
      group('Off the air by itself', lists.itself),
      group('Flight list in trouble, still on the boards', lists.trouble),
      group('Today only', lists.today),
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
    var top = heading('Screens', 'Every TV that was given a job here. A TV that is not in the list shows whatever address was opened on it.', screensAllowed(), 'an Admin, or a Manager of the airport,');
    if (!screensAllowed()) return [top, el('div', { class: 'card' }, el('p', { class: 'quiet' }, say('Only an Admin, or a Manager of an airport, can see the list of screens.')))];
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
        !canHere() ? el('p', { class: 'quiet' }, say('You are not a Manager of {airport}, so its screens are not yours to see or change. Yours are below.', { airport: place(state.airport) })) :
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
      var open = !!state.screenOpen[s.code], own = choicesWords(s.choices, s.board);
      // a TV that plays a design: its name, from the designs of its airport
      if (s.design && !state.designs[s.airport]) loadDesigns(s.airport);
      return el('li', {}, el('span', { class: 'tile' }, icon('screens')),
        el('span', { class: 'row-words' }, el('b', {}, spoken(s.called)),
          el('span', {}, say(s.airport === state.airport ? '{shows}. Code {code}.' : '{shows}, {airport}. Code {code}.', { shows: showsWords(s), airport: place(s.airport), code: s.code })),
          own ? el('span', { id: 'own-' + s.code }, own) : null,
          s.design ? el('span', { id: 'design-' + s.code }, say('Plays the Studio design {design} instead of the board of the airport.', { design: designName(s.airport, s.design) })) : null,
          isDocked(s.airport) ? el('span', { class: 'warn-words' }, say('{airport} is in dry dock, so this TV shows other airports.', { airport: place(s.airport) })) : null),
        el('span', { class: 'actions' },
          button('Choices', { id: 'choices-' + s.code, 'aria-expanded': open ? 'true' : 'false', 'aria-controls': 'choices-area-' + s.code, 'aria-label': say('Choices of {name}', { name: s.called }),
            on: { click: function () { if (open) { delete state.screenOpen[s.code]; delete state.screenDrafts[s.code]; } else state.screenOpen[s.code] = true; draw(); } } }),
          canChange(s.airport) ? button('Change', { id: 'change-' + s.code, 'aria-label': say('Change {name}', { name: s.called }), on: { click: function () { screenPanel(s); } } }) : null,
          canChange(s.airport) ? button('Remove', { id: 'remove-' + s.code, 'aria-label': say('Remove {name}', { name: s.called }), on: { click: function () { removeScreen(s); } } }, 'quiet-danger') : null),
        open ? choicesArea(s) : null);
    }));
  }

  // ── A TV'S OWN CHOICES (v24231) ───────────────────────────────────────────
  // Beside what it shows, one TV can speak its own languages, show only
  // departures or only arrivals, be turned, leave a gate screen block out, or
  // show one belt. Saved on its line in the list; the TV takes them within
  // 2 minutes (the saved line can take about a minute to reach it, and the TV
  // checks every 30 seconds), and an address typed with
  // ?langs=, ?mode= or ?rot= still decides on that page.
  /** The choices a screen has, as the page works with them. v24246 — with
   *  the order of the gate blocks (left to right; `ordered` when the line
   *  has an order of its own), and the background of a gate TV and its
   *  pictures. A bag row size on a line is not read: the page offers none,
   *  and a save from here leaves it out (the TV is then back on its own). */
  function screenChoices(raw, board) {
    var c = plainObject(raw), out = { langs: [], view: '', turned: '', blocks: { aircraft: true, media: true, map: true }, order: usualOrder(), ordered: false, bg: '', pics: [] };
    if (Array.isArray(c.langs)) c.langs.forEach(function (l) { if (labelOf(SCREEN_LANGS, l) && out.langs.indexOf(l) === -1 && out.langs.length < 2) out.langs.push(l); });
    if (board === 'fids' && labelOf(SCREEN_VIEWS, c.view)) out.view = c.view;
    if (labelOf(SCREEN_TURNS, c.turned)) out.turned = c.turned;
    if (board === 'gids' && c.blocks && typeof c.blocks === 'object') {
      SCREEN_BLOCKS.forEach(function (b) { out.blocks[b.value] = c.blocks[b.value] !== false; });
      if (Array.isArray(c.blocks.order) && c.blocks.order.length) { out.order = blockOrder(c.blocks.order); out.ordered = true; }
    }
    var bg = plainObject(c.bg);
    if (board === 'gids' && bg.mode && labelOf(SCREEN_BGS, bg.mode)) {
      out.bg = bg.mode;
      if (bg.mode === 'custom' && Array.isArray(bg.pics)) bg.pics.forEach(function (id) { if (typeof id === 'string' && id && out.pics.indexOf(id) === -1) out.pics.push(id); });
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
  /** What is sent: only what differs from the usual (the server keeps no
   *  more). v24246 — an order of its own is sent even when it is the usual
   *  one: it puts the TV on that order, over one kept in the browser on it. */
  function choicesBody(c, board) {
    var out = {};
    if (c.langs.length) out.langs = c.langs.slice(0, 2);
    if (board === 'fids' && c.view) out.view = c.view;
    if (c.turned) out.turned = c.turned;
    var ordered = board === 'gids' && !!c.ordered;
    if (board === 'gids' && (ordered || SCREEN_BLOCKS.some(function (b) { return !c.blocks[b.value]; }))) {
      out.blocks = {};
      SCREEN_BLOCKS.forEach(function (b) { out.blocks[b.value] = !!c.blocks[b.value]; });
      if (ordered) out.blocks.order = c.order.slice();
    }
    if (board === 'gids' && c.bg) out.bg = c.bg === 'custom' ? { mode: 'custom', pics: c.pics.slice() } : { mode: c.bg };
    return Object.keys(out).length ? out : null;
  }
  /** The choices of a TV in a line of words, or '' when it has none. */
  function choicesWords(c, board) {
    var said = [], block = function (k) { return small(sayLabel(SCREEN_BLOCKS, k)); };
    // a language keeps its capital in an English sentence, and has none in a French one
    var tongue = function (l) { var w = sayLabel(SCREEN_LANGS, l); return pageLang === 'fr' ? small(w) : w; };
    if (c.langs.length) said.push(c.langs.length === 1 ? say('In {language} only', { language: tongue(c.langs[0]) }) : say('In {first} and {second}', { first: tongue(c.langs[0]), second: tongue(c.langs[1]) }));
    if (board === 'fids' && c.view) said.push(sayLabel(SCREEN_VIEWS, c.view));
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
  function choicesProblem(c, belt, board) {
    if (c.langs.length > 1 && c.langs[0] === c.langs[1]) return 'Pick two different languages, or one.';
    if (board === 'gids' && !SCREEN_BLOCKS.some(function (b) { return c.blocks[b.value]; })) return 'Keep at least one block on: a gate screen needs something to show.';
    if (board === 'gids' && c.bg === 'custom' && !c.pics.length) return 'Add at least one picture from the library, or pick another background.';
    if (board === 'gids' && c.bg === 'custom' && c.pics.length > SCREEN_BG_PICS_MAX) return later('A background takes at most {n} pictures.', { n: SCREEN_BG_PICS_MAX });
    if (board === 'bids' && belt && !BELT.test(belt)) return 'A belt looks like 2, 4A or 1-4.';
    return '';
  }
  // ── A GATE TV: ITS BLOCKS IN ORDER, AND ITS BACKGROUND (v24246) ──────────
  /** The gate blocks of a TV, from the left of the screen: on or off, Up and Down. */
  function blocksChoice(s, c, may, keep) {
    var code = s.code;
    var move = function (k, step) {
      var at = c.order.indexOf(k), to = at + step;
      if (at < 0 || to < 0 || to >= c.order.length) return;
      c.order.splice(at, 1); c.order.splice(to, 0, k); c.ordered = true; keep();
    };
    return el('div', { class: 'ask' }, el('span', { class: 'over' }, say('Gate screen blocks')),
      el('p', { class: 'hint' }, say('From the left of the screen: the first one here is on the left. Up and Down move a block.')),
      c.ordered ? null : el('p', { class: 'hint', id: 'block-order-tv-' + code }, say('No order of its own yet: the TV shows the order kept on it, which is this one unless staff moved a block in the menu on that TV. Moving a block here gives this TV its own order.')),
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
  /** The background of a gate TV, and the pictures of a custom one. */
  function backgroundChoice(s, c, may, keep) {
    var code = s.code;
    var kids = [el('span', { class: 'over' }, say('Background')),
      choice({ id: 'bg-' + code, label: later('Background of {name}', { name: s.called }), options: SCREEN_BGS, value: c.bg, disabled: !may, pick: function (v) { c.bg = v; keep(); } }),
      el('p', { class: 'hint' }, say(c.bg ? 'For this TV, over what was picked in the menu on it.' : 'The city photo, or what staff picked in the menu on this TV.') +
        ' ' + say('It shows where a gate shows a picture: when no flight is at the gate, at a gate for arrivals only, and on the welcome panel.'))];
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
        el('p', { class: 'hint' }, say('They take turns behind the gate, in this order. Up to {n}.', { n: SCREEN_BG_PICS_MAX })),
        may && c.pics.length < SCREEN_BG_PICS_MAX ? el('div', { class: 'actions left' }, button('Add a picture', { id: 'bgpic-add-' + code, on: { click: function () { pickBackground(s, c, keep); } } })) : null);
    }
    return el('div', { class: 'ask' }, kids);
  }
  /** Pick a picture of the library for the background of a gate TV. */
  function pickBackground(s, c, keep) {
    var words = '', shown = 24;
    var panel = openPanel({
      title: later('Add a picture behind {name}', { name: s.called }), wide: true, focus: 'bgpick-words',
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
              closeAll();
              if (c.pics.indexOf(i.id) === -1 && c.pics.length < SCREEN_BG_PICS_MAX) c.pics.push(i.id);
              keep();
            } } }, el('span', { class: 'thumb' }, picture(i.url)), el('span', { class: 'thumb-name' }, itemName(i)),
              el('span', { class: 'thumb-words' }, say(labelOf(MEDIA_KINDS, i.category || 'ads') || 'Picture'))));
          })) : el('p', { class: 'quiet' }, say(words ? 'No picture by that name in the library.' : 'No other picture in the library. Pictures are added on the Library page.')),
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
    var b = plainObject(plainObject(s.stored).before);
    return labelOf(SCREEN_BOARDS, b.board) ? { board: b.board, gate: String(b.gate || ''), belt: String(b.belt || ''), choices: b.choices || null } : null;
  }
  /** The Design choice of a TV: Board of the airport, or a published design that fits. */
  function designChoice(s, draft, may, keep) {
    if (!labelOf(SCREEN_BOARDS, s.board)) return null;
    var id = 'design-of-' + s.code, box = state.designs[s.airport];
    if (!box) loadDesigns(s.airport);
    if (!ready(box)) {
      return el('div', { class: 'ask' }, el('span', { class: 'over' }, say('Design')),
        box && box.failed ? el('p', { class: 'hint' }, say('The Studio designs of {airport} could not be read. This TV keeps the design it has.', { airport: place(s.airport) })) :
          el('p', { class: 'quiet' }, say('Reading the Studio designs...')));
    }
    var list = plainObject(box.data);
    // v24278 — a check-in TV has no board of its own without a design
    var before = s.design ? lineBefore(s) : null, desk = s.board === 'checkin' && !before;
    var usual = desk ? say('No design (the departures board)') : before ? say('Board of the airport ({shows})', { shows: showsWords(before) }) : say('Board of the airport');
    var options = [{ value: '', label: usual }];   // said already: the names of designs are among them
    Object.keys(list).forEach(function (k) {
      var d = plainObject(list[k]), live = plainObject(d.published);
      if (d.family === s.board && live.version) options.push({ value: k, label: say('{name} (version {n})', { name: String(d.name || k), n: live.version }) });
    });
    if (draft.design && !options.some(function (o) { return o.value === draft.design; })) options.push({ value: draft.design, label: say('A design that is not published any more') });
    var pick = el('select', { id: id, class: 'field', disabled: !may, 'aria-label': say('Design of {name}', { name: s.called }), on: { change: function (e) { draft.design = e.target.value; keep(); } } },
      options.map(function (o) { return el('option', { value: o.value }, o.label); }));
    pick.value = draft.design || '';
    return el('div', { class: 'ask' }, el('label', { for: id }, say('Design')), pick,
      el('p', { class: 'hint' }, say(options.length > 1
        ? (desk ? 'Pick the check-in design this TV shows. With none, or one it cannot play, it shows the departures of {airport}.'
          : before ? 'Board of the airport puts back what this TV showed before the design.'
          : 'Board of the airport is what the website shows for {airport}: its usual board, or the design put on it in the Display Studio. A TV that cannot play its own design shows it too.')
        : desk ? 'No check-in design is published at {airport} yet, so this TV shows the departures. Make one in the Display Studio (Design, in the list of sections).'
        : 'No design for this kind of screen is published at {airport} yet. Designs are made and published in the Display Studio.', { airport: place(s.airport) })));
  }
  function choicesArea(s) {
    var may = canChange(s.airport), code = s.code;
    var draft = state.screenDrafts[code] || { choices: JSON.parse(JSON.stringify(s.choices)), belt: s.belt, design: s.design };
    var c = draft.choices;
    var changed = !sameThing(choicesBody(c, s.board), choicesBody(s.choices, s.board)) || (s.board === 'bids' && tidy(draft.belt).toUpperCase() !== s.belt)
      || (draft.design || '') !== s.design;
    var keep = function () { state.screenDrafts[code] = draft; draw(); };
    var langList = function (id, label, spokenAs, value, options, pick, off) {
      var box = el('select', { id: id, class: 'field', disabled: !may || !!off, 'aria-label': spokenAs, on: { change: function (e) { pick(e.target.value); } } },
        options.map(function (o) { return el('option', { value: o.value }, say(o.label)); }));
      box.value = value;
      return el('div', { class: 'ask' }, el('label', { for: id }, label), box);
    };
    var main = c.langs[0] || '', second = c.langs[1] || '';
    var kids = [
      el('h3', {}, say('Choices of {name}', { name: s.called })),
      may ? el('p', { class: 'hint' }, say('For this TV only. It takes them within 2 minutes.')) :
        el('p', { class: 'notice' }, say('You can look here, but not change them: only {who} can.', { who: managerOf(s.airport) })),
      el('div', { class: 'pair' },
        langList('langs-main-' + code, say('Main language'), say('Main language of {name}', { name: s.called }), main, [{ value: '', label: 'As the airport' }].concat(SCREEN_LANGS), function (v) {
          c.langs = v ? [v].concat(second && second !== v ? [second] : []) : []; keep();
        }),
        langList('langs-second-' + code, say('Second language'), say('Second language of {name}', { name: s.called }), second, [{ value: '', label: 'None' }].concat(SCREEN_LANGS.filter(function (l) { return l.value !== main; })), function (v) {
          if (!main) return;
          c.langs = v ? [main, v] : [main]; keep();
        }, !main)),
      main ? null : el('p', { class: 'hint' }, say('With no main language picked, the TV speaks the languages of the airport.')),
      designChoice(s, draft, may, keep),
      s.board === 'fids' ? el('div', { class: 'ask' }, el('span', { class: 'over' }, say('What it shows')),
        choice({ id: 'view-' + code, label: later('What {name} shows', { name: s.called }), options: SCREEN_VIEWS, value: c.view, disabled: !may, pick: function (v) { c.view = v; keep(); } })) : null,
      el('div', { class: 'ask' }, el('span', { class: 'over' }, say('How the TV stands')),
        choice({ id: 'turned-' + code, label: later('How {name} stands', { name: s.called }), options: SCREEN_TURNS, value: c.turned, disabled: !may, pick: function (v) { c.turned = v; keep(); } }),
        el('p', { class: 'hint' }, say('For a TV hung on its side. Upright when the TV turns its own picture; if it does not, the turn that shows the board the right way up (right is the way a clock turns).'))),
      s.board === 'gids' ? blocksChoice(s, c, may, keep) : null,
      s.board === 'gids' ? backgroundChoice(s, c, may, keep) : null,
      s.board === 'bids' ? el('div', { class: 'ask' }, el('label', { for: 'belt-' + code }, say('Belt')),
        el('input', { type: 'text', id: 'belt-' + code, class: 'field short', value: draft.belt, maxlength: '7', autocomplete: 'off', spellcheck: 'false', disabled: !may,
          on: { input: function (e) { draft.belt = e.target.value; state.screenDrafts[code] = draft; if (changed !== (tidy(draft.belt).toUpperCase() !== s.belt)) draw(); } } }),
        el('p', { class: 'hint' }, say('Like 2, 4A or 1-4. Left empty, the TV keeps a belt its address names, or picks one by itself.'))) : null,
      line('choices-' + code),
      may && changed ? el('div', { class: 'actions' },
        button('Undo', { id: 'undo-choices-' + code, on: { click: function () { delete state.screenDrafts[code]; note('choices-' + code, '', ''); draw(); } } }),
        button('Save choices', { id: 'save-choices-' + code, on: { click: function () { saveChoices(s, draft); } } }, 'primary')) : null
    ];
    return el('div', { class: 'choices', id: 'choices-area-' + code, role: 'group', 'aria-label': say('Choices of {name}', { name: s.called }) }, kids);
  }
  function saveChoices(s, draft) {
    var belt = s.board === 'bids' ? tidy(draft.belt).toUpperCase() : '';
    // v24246 — a picture taken out of the library since is left out (the
    // server takes pictures of the library only)
    var c = draft.choices;
    if (s.board === 'gids' && c.bg === 'custom' && ready(state.library)) {
      c = JSON.parse(JSON.stringify(c));
      c.pics = c.pics.filter(function (id) { return !!itemById(id); });
    }
    var problem = choicesProblem(c, belt, s.board);
    if (problem) { note('choices-' + s.code, 'bad', problem); return; }
    var was = plainObject(s.stored);
    // the screen as it is, with its own choices: the server replaces the whole line
    var body = { name: String(was.name || s.name), airport: s.airport, board: s.board, gate: String(was.gate || ''), belt: belt, choices: choicesBody(c, s.board) };
    // v24237 — the design goes only when it changed: left out, the TV keeps it
    var design = draft.design === undefined ? s.design : (draft.design || '');
    if (design !== s.design) body.design = design || null;
    // v24278 — off a TV that was something else before it: that board again.
    // Its belt and its choices are left out: the server puts them back with it
    var before = s.design && !design ? lineBefore(s) : null, choices = before ? before.choices : body.choices;
    if (before) { body.board = before.board; body.gate = before.gate; belt = before.belt; delete body.belt; delete body.choices; }
    save({
      line: 'choices-' + s.code, record: 'screens', airport: s.airport, where: later('screen {name} ({code})', { name: s.called, code: s.code }), when: 'The TV changes within 2 minutes.',
      why: function (a) { return a.status === 403 && !isAdmin() && canChange(s.airport) ? 'Not saved: that TV is a screen of another airport now, so it is not yours to change. An Admin can.' : ''; },
      send: function () { return { method: 'PUT', path: '/api/screens/' + s.code, body: body }; },
      kept: function (a) { var k = plainObject(a.screen); return k.board === body.board && String(k.belt || '') === belt && sameThing(k.choices || null, choices) && String(k.design || '') === design; },
      done: function (a) { state.screens.data[s.code] = a.screen; state.screens = fresher(state.screens.data); delete state.screenDrafts[s.code]; }
    });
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
  function screenPanel(s) {
    // (a TV kept with no name has an empty field: s.name is then words for the server)
    var f = { code: s ? s.code : '', name: s ? tidy(s.stored.name) : '', airport: s ? s.airport : state.airport, board: s ? s.board : 'fids', gate: s ? s.gate : '' };
    var first = JSON.stringify(f);
    state.lines.screen = null;
    var text = function (id, label, key, hint, props) {
      var p = { type: 'text', id: id, class: 'field', value: f[key], autocomplete: 'off', spellcheck: 'false', on: { input: function (e) { f[key] = e.target.value; }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); press(); } } } };
      Object.keys(props || {}).forEach(function (k) { p[k] = props[k]; });
      return el('div', { class: 'ask' }, el('label', { for: id }, label), el('input', p), hint ? el('p', { class: 'hint' }, hint) : null);
    };
    var press = function () {
      var send = { code: tidy(f.code).toUpperCase(), name: tidy(f.name).slice(0, 48), airport: f.airport, board: f.board, gate: f.board === 'gids' ? tidy(f.gate).toUpperCase() : '' };
      var other = !s && state.screens.data[send.code];
      var problem = screenProblem(send, other ? tidy(other.name) || send.code : '');
      if (problem) { note('screen', 'bad', problem); return; }
      var body = { name: send.name, airport: send.airport, board: send.board, gate: send.gate };
      save({
        line: 'screen', record: 'screens', airport: send.airport, what: later('Screen {name} ({code})', { name: send.name, code: send.code }), where: later('screen {name} ({code})', { name: send.name, code: send.code }), when: 'The TV changes within 2 minutes.',
        // the server keeps a TV that another airport has where it is
        why: function (a) { return a.status === 403 && !isAdmin() && canChange(send.airport) ? 'Not saved: that TV is a screen of another airport, so it is not yours to change. An Admin can move it.' : ''; },
        send: function () { return { method: 'PUT', path: '/api/screens/' + send.code, body: body }; },
        kept: function (a) { var k = plainObject(a.screen); return Object.keys(body).every(function (n) { return k[n] === body[n]; }); },
        done: function (a) { state.screens.data[send.code] = a.screen; state.screens = fresher(state.screens.data); },
        after: function () {
          state.lines.screens = state.lines.screen; state.lines.screen = null;
          panel.close();
        }
      });
    };
    var panel = openPanel({
      title: s ? later('Change {name}', { name: s.called }) : 'Add a screen', focus: s ? 'screen-name' : 'screen-code',
      typed: function () { return JSON.stringify(f) !== first; },
      draw: function () {
        return [
          s ? el('p', { class: 'quiet' }, say('Code {code}', { code: s.code })) : text('screen-code', say('Code on the TV'), 'code', say('Open {address} on the TV to see it.', { address: 'fids.orionconnected.com/screen' }), { maxlength: '6', class: 'field code-big', autocapitalize: 'characters' }),
          text('screen-name', say('Name'), 'name', say('For you, so you know which TV it is.'), { maxlength: '48', placeholder: say('Gate {gate}', { gate: '4' }) }),
          el('div', { class: 'ask' }, el('span', { class: 'over' }, say('What it shows')),
            choice({ id: 'screen-board', label: 'What it shows', options: SCREEN_BOARDS, value: f.board, pick: function (v) { f.board = v; panel.draw(); } })),
          f.board === 'checkin' ? el('p', { class: 'hint' }, say('It shows the departures until you give it a check-in design: press Choices beside it after you save.')) : null,
          f.board === 'gids' ? text('screen-gate', say('Gate'), 'gate', say('Like 4, A4, C77 or 12B. Left empty, the TV picks a gate by itself.'), { maxlength: '5' }) : null,
          el('div', { class: 'ask' }, el('label', { for: 'screen-airport' }, say('Airport')),
            finder({ id: 'screen-airport', label: 'Airport of this screen', hint: 'Type a name or code', shown: place(f.airport), options: airportChoices(canChange), none: 'None of your airports by that name or code.', pick: function (c) { f.airport = c; panel.draw(); } })),
          line('screen'),
          el('div', { class: 'actions' }, button('Cancel', { on: { click: function () { panel.close(); } } }), button('Save', { id: 'save-screen', on: { click: press } }, 'primary'))
        ];
      }
    });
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
    var top = [heading('Media', 'The pictures and videos you can use, and which airline\'s gate screens play them.', isAdmin() || canHere()),
      !isAdmin() && canHere() ? el('p', { class: 'notice' }, say('You can set how often a video plays at {airport}. Only an Admin can change the rest of this page.', { airport: place(state.airport) })) : null];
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
  function itemWords(i) {
    if (i.source === 'youtube') return say(isPlaylist(i) ? 'YouTube playlist' : 'YouTube video');
    return [say(i.type === 'video' ? 'Video' : 'Picture'), fileSize(i.sizeBytes)].filter(Boolean).join(', ');
  }
  /**
   * How the gate screens play an ad: its time on screen, and for a video its
   * loop (v24240). When the time is up, the video under way plays to its end.
   * A single video played once ends its turn at its own end, whatever its
   * time: a short one before it, a long one after it. A playlist starts each
   * turn at its next video. Then the flights it is kept to, when it is (v24275).
   */
  function playWords(i) {
    var cities = adCities(i);
    return cities.length ? say('{how}. Only on flights to {cities}', { how: timeWords(i), cities: cities.map(place).join(', ') }) : timeWords(i);
  }
  function timeWords(i) {
    var t = { time: secondsWords(adSeconds(i)) };
    if (i.type !== 'video') return say('On screen {time}', t);
    if (!adLoops(i) && !isPlaylist(i)) return say('Plays once, to its end');
    if (!isPlaylist(i)) return say('Loops, on screen {time}, then to the end of the video under way', t);
    return adLoops(i) ? say('Loops the playlist, the next video each turn, on screen {time}, then to the end of the video under way', t)
      : say('Plays the playlist once, the next video each turn, on screen up to {time}, then to the end of the video under way', t);
  }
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

  function libraryCard() {
    var f = state.filter, admin = isAdmin();
    var items = state.library.data.filter(function (i) { return (!f.kind || (i.category || 'ads') === f.kind) && fold(i.label).indexOf(fold(f.words)) !== -1; })
      .sort(function (a, b) { return (Number(b.uploadedAt) || 0) - (Number(a.uploadedAt) || 0); });
    return el('section', { class: 'card', 'aria-label': say('Library') },
      el('div', { class: 'between' }, el('h2', {}, say('Library')), el('span', { class: 'quiet' }, count(state.library.data.length, '{n} item', '{n} items'))),
      admin ? el('div', { class: 'actions left' }, button('Add a file', { id: 'add-file', on: { click: filePanel } }, 'primary'), button('Add a YouTube video or playlist', { id: 'add-youtube', on: { click: youtubePanel } })) : null,
      line('library'),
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

  function itemPanel(id) {
    var first = itemById(id), name = first ? tidy(first.label) : '';
    if (!first) return;
    state.lines.item = null; state.lines.playback = null; state.lines.flights = null;
    // the time on screen as typed ('' is the usual), and the loop (videos)
    var seconds = adSeconds(first) ? String(adSeconds(first)) : '', loops = adLoops(first);
    // the flights: every one of the airline, or only those to the cities picked
    var cities = adCities(first), only = cities.length > 0;
    var press = function () {
      var label = tidy(name).slice(0, 80);
      if (!label) { note('item', 'bad', 'Give it a name.'); return; }
      save({
        line: 'item', record: 'library', what: later('The new name "{name}"', { name: label }), words: later('Saved: it is called "{name}" now.', { name: label }),
        send: function () { return { method: 'PATCH', path: '/api/media-library/' + encodeURIComponent(id), body: { label: label } }; },
        kept: function (a) { return plainObject(a.item).label === label; }, done: takeLibrary
      });
    };
    var pressPlay = function () {
      var i = itemById(id), typed = tidy(seconds), secs = null;
      if (!i) return;
      if (typed) {
        secs = /^\d+$/.test(typed) ? Number(typed) : NaN;
        if (!(secs >= AD_SECONDS.least && secs <= AD_SECONDS.most)) { note('playback', 'bad', later('Give a number of seconds from {least} to {most}, or leave it empty for the usual {usual}.', AD_SECONDS)); return; }
      }
      var video = i.type === 'video', body = { duration: secs };
      if (video) body.loop = loops;
      var told = !video ? 'Saved. On screen {time}. {when}' : loops ? 'Saved. On screen {time}, looping. {when}' : 'Saved. On screen {time}, played once. {when}';
      save({
        line: 'playback', record: 'library', what: later('The time on screen of "{name}"', { name: itemCalled(i) }), words: later(told, { time: function () { return secondsWords(secs); }, when: later(GATE_LATER) }),
        send: function () { return { method: 'PATCH', path: '/api/media-library/' + encodeURIComponent(id), body: { playback: body } }; },
        kept: function (a) { var p = plainObject(plainObject(a.item).playback); return adSeconds(a.item) === (secs || 0) && (!video || (p.loop !== false) === loops); },
        done: takeLibrary
      });
    };
    var pressFlights = function () {
      var i = itemById(id), sent = only ? cities.slice() : [];
      if (!i) return;
      // never saved as every flight without a word
      if (only && !sent.length) { note('flights', 'bad', 'Not saved: no city is picked. Add one, or choose "Every flight of the airline".'); return; }
      if (sent.length > AD_CITIES_MOST) { note('flights', 'bad', later('Not saved: that is {n} cities. Pick {most} at most.', { n: sent.length, most: AD_CITIES_MOST })); return; }
      save({
        line: 'flights', record: 'library', what: later('The flights of "{name}"', { name: itemCalled(i) }),
        words: later(sent.length ? 'Saved. It plays only on flights to {cities}. {when}' : 'Saved. It plays on every flight of its airline. {when}', { cities: allPlaced(sent), when: later(GATE_LATER) }),
        send: function () { return { method: 'PATCH', path: '/api/media-library/' + encodeURIComponent(id), body: { playback: { to: sent.length ? sent : null } } }; },
        kept: function (a) { return !!plainObject(a.item).id && sameCities(adCities(a.item), sent); },
        done: takeLibrary
      });
    };
    openPanel({
      title: 'Library item', wide: true,
      // a new name, a time on screen or loop, or other flights, not saved
      typed: function () {
        var i = itemById(id);
        if (!i || !isAdmin()) return false;
        var play = (i.category || 'ads') === 'ads' && (tidy(seconds) !== (adSeconds(i) ? String(adSeconds(i)) : '') || (i.type === 'video' && loops !== adLoops(i))
          || only !== adCities(i).length > 0 || (only && !sameCities(cities, adCities(i))));
        return tidy(name) !== tidy(i.label) || play;
      },
      draw: function () {
        var i = itemById(id);
        if (!i) return el('p', {}, say('It is not in the library any more.'));
        var url = pictureUrl(i.url), used = usedBy(id), admin = isAdmin(), logos = logoOf(i);
        return [
          el('div', { class: 'viewer' }, url ? (i.type === 'video' ? el('video', { src: url, controls: true, preload: 'metadata', playsinline: true }) : picture(url, itemName(i))) : el('p', { class: 'quiet' }, i.source === 'youtube' ? say('{what}, plays from YouTube', { what: itemWords(i) }) : say('This page cannot show it.'))),
          el('div', { class: 'ask' }, el('label', { for: 'item-name' }, say('Name')), el('div', { class: 'together' },
            el('input', { type: 'text', id: 'item-name', class: 'field', maxlength: '80', value: name, disabled: !admin, on: { input: function (e) { name = e.target.value; }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); press(); } } } }),
            admin ? button('Save', { id: 'save-item', on: { click: press } }, 'primary') : null)),
          line('item'),
          (i.category || 'ads') === 'ads' ? [playControls(i, admin), flightControls(admin)] : null,
          el('p', { class: 'quiet' }, say(when(Number(i.uploadedAt)) ? '{what}. {kind}. Added {date}.' : '{what}. {kind}. Added some time ago.', {
            what: itemWords(i), kind: say(labelOf(MEDIA_KINDS, i.category || 'ads') || 'Gate screen ads'), date: when(Number(i.uploadedAt))
          })),
          el('p', { class: 'quiet' }, used.length ? say('Plays on the gate screens of {airlines}.', { airlines: used.map(airlineName).join(', ') }) : say('No airline plays it.')),
          logos.length ? el('p', { class: 'quiet', id: 'item-logo-of' }, logoWords(logos)) : null,
          admin ? el('div', { class: 'actions left' }, button('Delete it', { id: 'delete-item', on: { click: function () { deleteItem(i, used); } } }, 'quiet-danger')) : null
        ];
      }
    });
    // How long the gate screens show it, and whether a video loops.
    function playControls(i, admin) {
      var video = i.type === 'video';
      return el('div', { class: 'ask' },
        el('label', { for: 'item-seconds' }, say('Time on screen, in seconds')),
        el('div', { class: 'together' },
          el('input', { type: 'text', id: 'item-seconds', class: 'field short', inputmode: 'numeric', maxlength: '3', placeholder: String(AD_SECONDS.usual), value: seconds, disabled: !admin, on: { input: function (e) { seconds = e.target.value; }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); pressPlay(); } } } }),
          admin && !video ? button('Save', { id: 'save-playback', on: { click: pressPlay } }, 'primary') : null),
        el('p', { class: 'hint' }, say(video ? 'How long before a gate screen moves on. The video under way plays to its end first, 10 minutes more at most.' : 'How long a gate screen shows it.') + ' ' + say('From {least} to {most}. Empty: the usual {usual}.', AD_SECONDS)),
        video ? el('span', { class: 'over' }, say('When the video ends')) : null,
        video ? choice({ id: 'item-loop', label: 'When the video ends', options: [{ value: 'on', label: isPlaylist(i) ? 'Loop the playlist' : 'Loop it' }, { value: 'off', label: 'Play it once, then move on' }], value: loops ? 'on' : 'off', disabled: !admin, pick: function (v) { loops = v === 'on'; draw(); } }) : null,
        admin && video ? el('div', { class: 'actions left' }, button('Save', { id: 'save-playback', on: { click: pressPlay } }, 'primary')) : null,
        line('playback'));
    }
    // v24275 — which flights it plays on, by where they go (playback.to): a
    // video about a city plays to the people going there, not to the ones
    // leaving it. It has its own Save, beside what it saves.
    function flightControls(admin) {
      var changed = function () { note('flights', '', ''); draw(); }, add = cities.length ? 'Add another city' : 'Add a city';
      return el('div', { class: 'ask', id: 'item-flights-part' },
        el('span', { class: 'over' }, say('Which flights')),
        choice({ id: 'item-flights', label: 'Which flights', options: [{ value: 'every', label: 'Every flight of the airline' }, { value: 'only', label: 'Only flights to these cities' }], value: only ? 'only' : 'every', disabled: !admin, pick: function (v) { only = v === 'only'; changed(); } }),
        only ? [
          el('p', { class: 'hint' }, say('It plays at the gate of a flight that goes there, or stops there on the way, at any airport.')),
          cities.length ? el('ul', { class: 'rows', 'aria-label': say('Cities picked') }, cities.map(function (c) {
            return el('li', {}, el('span', { class: 'row-words' }, el('b', {}, place(c))),
              admin ? button('Remove', { id: 'flight-off-' + c, 'aria-label': say('Remove {name}', { name: place(c) }), on: { click: function () { cities.splice(cities.indexOf(c), 1); changed(); focusAgain('save-flights'); } } }, 'quiet-danger') : null);
          })) : null,
          admin ? el('div', { class: 'ask' }, el('label', { for: 'flights-find' }, say(add)),
            finder({ id: 'flights-find', label: add, hint: 'Type a name or code', free: /^[A-Z]{3}$/, none: 'No airport of ours by that name. Its own three-letter code works too: JFK, not NYC.',
              options: airportChoices(function (c) { return cities.indexOf(c) === -1; }),
              pick: function (c) { if (cities.indexOf(c) === -1) cities.push(c); changed(); } })) : null
        ] : null,
        admin ? el('div', { class: 'actions left' }, button('Save', { id: 'save-flights', 'aria-label': say('Save which flights'), on: { click: pressFlights } }, 'primary')) : null,
        line('flights'));
    }
    function sameCities(a, b) { return a.slice().sort().join() === b.slice().sort().join(); }
  }
  // v24247 — THE LOGO OF AN AIRPORT IS NOT DELETED. The server refuses it
  // (handleDeleteLibraryItem, 409 with the airports); this page names them
  // first, and says what to do instead.
  function logoInstead(codes) {
    return codes.length > 1 ? 'Under Airport, pick another logo for those airports or take their logo off. Then this one can be deleted.'
      : 'Under Airport, pick another logo for that airport or take its logo off. Then this one can be deleted.';
  }
  function deleteItem(i, used) {
    var logos = logoOf(i);
    if (logos.length) {
      question({ title: later('"{name}" cannot be deleted', { name: itemCalled(i) }), body: [function () { return logoWords(logos); }, logoInstead(logos)] });
      return;
    }
    question({
      title: later('Delete "{name}"?', { name: itemCalled(i) }), yes: 'Delete it',
      body: ['It is taken out of the library and its file is deleted. It cannot be brought back.',
        used.length ? later('It stops playing on the gate screens of {airlines}.', { airlines: used.map(airlineName).join(', ') }) : '',
        i.category === 'airport-logo' ? (ready(state.logos) ? 'No airport has it as its logo.' : 'If an airport has it as its logo, it is not deleted.') : ''].filter(Boolean),
      run: function () {
        save({
          line: 'library', record: 'library', words: later('Deleted "{name}" from the library.', { name: itemCalled(i) }), busy: 'Deleting...',
          send: function () { return { method: 'DELETE', path: '/api/media-library/' + encodeURIComponent(i.id) }; },
          why: function (a) {
            var codes = a.status === 409 && a.data ? codesOf(a.data.airports) : [];
            if (codes.length) return function () { return say('Not deleted: {reason}', { reason: smallFirst(logoWords(codes)) }) + ' ' + say(logoInstead(codes)); };
            // an airline logo the old staff menu put on the boards of an airport
            var airlines = a.status === 409 && a.data && Array.isArray(a.data.airlines) ? a.data.airlines.filter(function (u) { return u && codesOf([u.airport]).length; }) : [];
            return airlines.length ? later('Not deleted: the old staff menu on a board has it as the logo of {airlines}. Take it off there first. Then this one can be deleted.', { airlines: function () {
              return airlines.map(function (u) {
                return say('{airline} at {airport}', { airline: u.airline ? airlineName(u.airline) : say('an airline'), airport: place(codesOf([u.airport])[0]) });
              }).join(', ');
            } }) : '';
          },
          kept: function (a) { return a.success === true && !hasItem(a, i.id); },
          done: function (a) { takeLibrary(a); loadMedia(true); }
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
          el('div', { class: 'actions' }, button('Cancel', { on: { click: function () { panel.close(); } } }), button('Upload', { id: 'upload', on: { click: send } }, 'primary'))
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
            el('p', { class: 'hint' }, say('A playlist plays its videos one after the other on the gate screens.'))),
          el('div', { class: 'ask' }, el('label', { for: 'youtube-name' }, say('Name')), el('input', { type: 'text', id: 'youtube-name', class: 'field', maxlength: '80', value: name, on: { input: function (e) { name = e.target.value; }, keydown: enter } })),
          line('youtube'),
          el('div', { class: 'actions' }, button('Cancel', { on: { click: function () { panel.close(); } } }), button('Add it', { id: 'add-it', on: { click: send } }, 'primary'))
        ];
      }
    });
  }

  function adsCard() {
    if (!ready(state.ads)) return waiting(state.ads, 'the ads', loadMedia);
    var ads = state.ads.data, admin = isAdmin(), code = state.airline;
    var playing = Object.keys(ads).filter(function (c) { return adIds(ads[c]).length; }).sort(function (a, b) { return airlineName(a).localeCompare(airlineName(b)); });
    var ids = code ? adIds(ads[code]) : [];
    return card('Ads by airline', 'the gate screens of that airline, at every airport', [
      el('div', { class: 'picks' }, playing.map(function (c) {
        return el('button', { type: 'button', id: 'ads-' + c, class: 'pill' + (c === code ? ' on' : ''), 'aria-pressed': c === code ? 'true' : 'false', on: { click: function () { state.airline = c === code ? '' : c; state.lines.ads = null; draw(); } } },
          airlineName(c), el('span', { class: 'n' }, String(adIds(ads[c]).length)));
      }), playing.length ? null : el('span', { class: 'quiet' }, say('No airline plays an ad of yours yet.'))),
      el('div', { class: 'ask' }, el('label', { for: 'ads-airline' }, say(playing.length ? 'Another airline' : 'Airline')),
        finder({ id: 'ads-airline', label: 'Airline', hint: 'Type a name or code', options: AIRLINES, free: /^[A-Z0-9]{2}$/, none: 'No airline by that name. Its two-letter code works too.', pick: function (c) { state.airline = c; state.lines.ads = null; draw(); } })),
      code ? el('div', { class: 'ads' },
        el('div', { class: 'between' }, el('h3', {}, airlineName(code)), admin ? button('Add from the library', { id: 'add-ads', on: { click: function () { adsPanel(code); } } }, 'primary') : null),
        ids.length ? ['videos', 'images'].map(function (slot) { return adsList(code, slot, admin); })
          : el('p', { class: 'quiet' }, say('Nothing of yours plays here yet. Its gate screens show their usual pages.'))) : null,
      line('ads'),
      el('p', { class: 'hint' }, say('They take turns with the usual pages. {when} The YouTube streams play pictures only.', { when: say(GATE_LATER) }))
    ]);
  }
  /** One of an airline's two lists (videos, pictures): how it plays, its main ad, its order. */
  function adsList(code, slot, admin) {
    var all = adIds(state.ads.data[code]);
    var entry = plainObject(plainObject(state.ads.data[code])[slot]);
    var list = Array.isArray(entry.itemIds) ? entry.itemIds : [];
    if (!list.length) return null;
    // the number of each row runs on across both lists, as adIds has them
    var from = slot === 'videos' ? 0 : all.length - list.length;
    var mode = state.adModes[code + '/' + slot] || (entry.mode === 'single' ? 'single' : 'rotate');
    // the star goes where the gate screens play from: an ad no longer in the
    // library is skipped there, so the first one still in it takes the star
    var inLibrary = function (x) { return !!itemById(x); };
    var main = list.indexOf(entry.primaryId) !== -1 && inLibrary(entry.primaryId) ? entry.primaryId : (list.filter(inLibrary)[0] || list[0]);
    var films = slot === 'videos';
    return el('div', { class: 'ad-list' },
      el('h4', {}, say(films ? 'Videos' : 'Pictures')),
      choice({ id: 'ads-mode-' + slot, label: films ? 'How the videos play' : 'How the pictures play', options: AD_MODES, value: mode, disabled: !admin, pick: function (v) { adsMode(code, slot, v); } }),
      el('p', { class: 'hint' }, mode === 'single' ? say(films ? 'Only the main ad plays, every time the videos come round.' : 'Only the main ad plays, every time the pictures come round.') + (adCities(itemById(main)).length ? ' ' + say('On a flight it is not for, the first ad for that flight plays instead.') : '') : say('Each takes its turn, in this order, starting from the main ad.')),
      el('ul', { class: 'rows' }, list.map(function (id, k) {
        var i = itemById(id), n = from + k, name = i ? itemCalled(i) : later('it'), isMain = id === main;
        return el('li', {}, i ? thumb(i) : null,
          el('span', { class: 'row-words' },
            el('b', {}, i ? itemName(i) : say('Not in the library any more'), isMain ? el('span', { class: 'main-mark' }, ' ★ ' + say('Main ad')) : null),
            el('span', {}, i ? itemWords(i) + '. ' + playWords(i) + '.' : say('It does not play.'))),
          admin ? el('span', { class: 'actions' },
            isMain || !i ? null : button('Make it the main ad', { id: 'ad-main-' + n, 'aria-label': say('Make {name} the main ad of {airline}', { name: name, airline: airlineName(code) }), on: { click: function () { adsMain(code, slot, id, name); } } }),
            k > 0 ? button('Up', { id: 'ad-up-' + n, 'aria-label': say('Move {name} up', { name: name }), on: { click: function () { adsMove(code, slot, id, -1, name); } } }) : null,
            k < list.length - 1 ? button('Down', { id: 'ad-down-' + n, 'aria-label': say('Move {name} down', { name: name }), on: { click: function () { adsMove(code, slot, id, 1, name); } } }) : null,
            button('Take off', { id: 'ad-off-' + n, 'aria-label': say('Take {name} off {airline}', { name: name, airline: airlineName(code) }), on: { click: function () { takeOff(code, id, i); } } }, 'quiet-danger')) : null);
      })));
  }
  function adsMode(code, slot, mode) {
    var key = code + '/' + slot;
    state.adModes[key] = mode; draw();
    // shown while it is saved; what the server kept is shown after, saved or not
    return adsChange(code, later(slot === 'videos' ? '{how} for the videos of {airline}. {when}' : '{how} for the pictures of {airline}. {when}', { how: later(labelOf(AD_MODES, mode)), airline: airlineName(code), when: later(GATE_LATER) }),
      function (mine) { mine[slot].mode = mode; },
      function (ids, l) { return plainObject(l[slot]).mode === mode; })
      .then(function (ok) { delete state.adModes[key]; draw(); return ok; }, function () { delete state.adModes[key]; draw(); return false; });
  }
  function adsMain(code, slot, id, name) {
    return adsChange(code, later('"{name}" is the main ad of {airline}. {when}', { name: name, airline: airlineName(code), when: later(GATE_LATER) }),
      function (mine) { if (mine[slot].itemIds.indexOf(id) !== -1) mine[slot].primaryId = id; },
      function (ids, l) { return plainObject(l[slot]).primaryId === id; });
  }
  function adsMove(code, slot, id, step, name) {
    var want = null;
    return adsChange(code, later(step < 0 ? 'Moved "{name}" up for {airline}. {when}' : 'Moved "{name}" down for {airline}. {when}', { name: name, airline: airlineName(code), when: later(GATE_LATER) }),
      function (mine) {
        var l = mine[slot].itemIds, at = l.indexOf(id), to = at + step;
        if (at !== -1 && to >= 0 && to < l.length) { l[at] = l[to]; l[to] = id; }
        want = l.slice();
      },
      function (ids, l) { return sameThing(plainObject(l[slot]).itemIds, want); });
  }
  /** The ads are one list for every airline, replaced whole: read, change one. */
  function adsChange(code, words, edit, kept, line, after) {
    return save({
      line: line || 'ads', record: 'ads', words: words, what: later('The ads of {airline}', { airline: airlineName(code) }),
      send: function () {
        return read('/api/media-assignments').then(function (d) {
          var all = {}, have = plainObject(d.airlines);
          Object.keys(have).forEach(function (c) { all[c] = have[c]; });
          var slot = function (name) {
            var s = plainObject(plainObject(have[code])[name]), out = {};
            Object.keys(s).forEach(function (k) { out[k] = s[k]; });
            out.mode = s.mode || 'rotate';
            out.itemIds = Array.isArray(s.itemIds) ? s.itemIds.slice() : [];
            return out;
          };
          var mine = { videos: slot('videos'), images: slot('images') };
          edit(mine);
          ['videos', 'images'].forEach(function (n) { if (mine[n].itemIds.indexOf(mine[n].primaryId) === -1) mine[n].primaryId = mine[n].itemIds[0] || null; });
          all[code] = mine;
          return { method: 'PUT', path: '/api/media-assignments', body: { airlines: all } };
        });
      },
      kept: function (a) { var l = plainObject(plainObject(a.config).airlines)[code]; return !!l && kept(adIds(l), plainObject(l)); },
      done: function (a) { state.ads = fresher(plainObject(a.config.airlines)); }, after: after
    });
  }
  function takeOff(code, id, item) {
    question({
      title: item ? later('Take "{name}" off {airline}?', { name: itemCalled(item), airline: airlineName(code) }) : later('Take it off {airline}?', { airline: airlineName(code) }), body: 'It stays in the library.', yes: 'Take it off',
      run: function () {
        adsChange(code, later('Taken off the gate screens of {airline}. They drop it within about 5 minutes.', { airline: airlineName(code) }),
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
      title: later('Add ads for {airline}', { airline: airlineName(code) }), wide: true, focus: 'ads-words', typed: function () { return Object.keys(chosen).length > 0; }, draw: function () {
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
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.close(); } } }),
            button(picked.length ? later('Add {n}', { n: picked.length }) : 'Add', { id: 'ads-go', disabled: !picked.length, on: { click: go } }, 'primary'))
        ];
      }
    });
    function go() {
      var items = Object.keys(chosen).map(function (k) { return chosen[k]; });
      if (!items.length) return;
      adsChange(code, later('Saved for the gate screens of {airline} at every airport. {when}', { airline: airlineName(code), when: later(GATE_LATER) }),
        function (mine) { items.forEach(function (i) { var l = mine[i.type === 'video' ? 'videos' : 'images'].itemIds; if (l.indexOf(i.id) === -1) l.push(i.id); }); },
        function (ids) { return items.every(function (i) { return ids.indexOf(i.id) !== -1; }); }, 'ads-add',
        function () { state.lines.ads = state.lines['ads-add']; state.lines['ads-add'] = null; panel.close(); });
    }
  }

  // ── PEOPLE ────────────────────────────────────────────────────────────────
  var ROLE_WORDS = 'An Admin can change everything here. A Manager can change the look, the name and logo, and the screens of their own airports, the ones beside their name, and on a screen they are signed in on, its gate or the status of a flight. A User can only look. Removing someone, or giving them a lower role, signs them out of every screen within about a minute.';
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
        var name = String(u.username), role = String(u.role || ''), draft = state.roleDrafts[name], mine = name === me, shown = tidy(u.displayName) || name;
        return el('li', {},
          el('span', { class: 'row-words' }, el('b', {}, shown), el('span', {}, say('Signs in as {name}.', { name: name }) + (mine ? ' ' + say('This is you.') : '')),
            role === 'operator' ? el('span', { class: 'airports-words', id: 'airports-of-' + name }, airportsWords(u.airports)) : null,
            // under the name, so the buttons on the right keep their room
            draft && !mine ? el('span', { class: 'not-yet warn-words', id: 'role-not-yet-' + name }, say('Not saved yet')) : null),
          mine ? el('span', { class: 'quiet' }, roleLabel(role)) : choice({ id: 'role-' + name, label: later('Role of {name}', { name: shown }), options: ROLES, value: draft || role, pick: function (v) { if (v === role) delete state.roleDrafts[name]; else state.roleDrafts[name] = v; draw(); } }),
          el('span', { class: 'actions' },
            draft && !mine ? button('Save', { id: 'save-role-' + name, on: { click: function () { saveRole(name, shown, draft); } } }, 'primary') : null,
            role === 'operator' && !mine ? button('Airports', { id: 'airports-' + name, 'aria-label': say('The airports of {name}', { name: shown }), on: { click: function () { airportsPanel(name, shown, u.airports); } } }) : null,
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
  function airportsWords(list) {
    var codes = codesOf(list);
    return codes.length ? say('Manager of {airports}.', { airports: codes.map(place).join(', ') }) : say('No airport yet, so they can change nothing.');
  }
  /** The airports a Manager may change, picked by an Admin. */
  function airportsPanel(name, shown, had) {
    var picked = codesOf(had);
    state.lines.airports = null;
    var press = function () {
      var sent = picked.slice();
      save({
        line: 'airports', record: 'person:' + name, what: later('The airports of {name}', { name: shown }),
        words: later(sent.length ? 'Saved: {name} is a Manager of {airports}. It applies from the next thing they do.' : 'Saved: {name} has no airport, so they can change nothing.', { name: shown, airports: allPlaced(sent) }),
        send: function () { return { method: 'PUT', path: '/auth/users/' + encodeURIComponent(name), body: { airports: sent } }; },
        kept: function (a) { return a.success === true && peopleNow(function (l) { return l.some(function (u) { return u.username === name && sameThing(codesOf(u.airports), sent); }); }); },
        after: function () { state.lines.people = state.lines.airports; state.lines.airports = null; panel.close(); }
      });
    };
    var panel = openPanel({
      title: later('The airports of {name}', { name: shown }), focus: 'airports-find',
      typed: function () { return picked.slice().sort().join() !== codesOf(had).slice().sort().join(); },
      draw: function () {
        return [
          el('p', { class: 'quiet' }, say('{name} can change the look, the name and logo, and the screens of these airports, and nothing else.', { name: shown })),
          picked.length ? el('ul', { class: 'rows' }, picked.map(function (c) {
            return el('li', {}, el('span', { class: 'row-words' }, el('b', {}, place(c))),
              button('Take off', { id: 'airport-off-' + c, 'aria-label': say('Take {name} off', { name: place(c) }), on: { click: function () { picked.splice(picked.indexOf(c), 1); panel.draw(); } } }, 'quiet-danger'));
          })) : el('p', { class: 'quiet' }, say('No airport yet, so {name} can change nothing.', { name: shown })),
          el('div', { class: 'ask' }, el('label', { for: 'airports-find' }, say('Add an airport')),
            finder({ id: 'airports-find', label: 'Add an airport', hint: 'Type a name or code', shown: '', none: 'No airport of ours by that name or code.',
              options: airportChoices(function (c) { return picked.indexOf(c) === -1; }),
              pick: function (c) { if (picked.indexOf(c) === -1) picked.push(c); panel.draw(); } })),
          line('airports'),
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.close(); } } }), button('Save', { id: 'save-airports', on: { click: press } }, 'primary'))
        ];
      }
    });
  }
  function lastAdmin(words) { return function (a) { return a.status === 409 ? words : ''; }; }
  var RANK = { viewer: 1, operator: 2, admin: 3 };
  function saveRole(name, shown, role) {
    var had = ((state.people && state.people.data) || []).filter(function (u) { return u && u.username === name; })[0];
    var lower = had && RANK[role] < (RANK[had.role] || 0);
    save({
      line: 'people', record: 'person:' + name, why: lastAdmin('Not saved: this is the last Admin, so it has to stay an Admin.'),
      // a lower role ends every sign-in they have (the server, at once)
      words: later(lower ? 'Saved: {name} is {role}. They are signed out of every screen, within about a minute, and sign in again as {role}.' : 'Saved: {name} is {role}. It applies from the next thing they do, within about a minute.', { name: shown, role: function () { return aRole(role); } }),
      send: function () { return { method: 'PUT', path: '/auth/users/' + encodeURIComponent(name), body: { role: role } }; },
      kept: function (a) { return a.success === true && peopleNow(function (l) { return l.some(function (u) { return u.username === name && u.role === role; }); }); },
      done: function () { delete state.roleDrafts[name]; }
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
    if (f.pass !== f.again) return 'The two passwords are not the same.';
    return '';
  }
  /** Two password fields, Show, and Make one for me. f holds them while the panel is open. */
  function passwordFields(f, panel, label) {   // label: said already
    var field = function (id, words, key) {
      return el('div', { class: 'ask' }, el('label', { for: id }, words),
        el('input', { type: f.show ? 'text' : 'password', id: id, class: 'field', value: f[key], maxlength: '200', autocomplete: 'new-password', autocapitalize: 'none', spellcheck: 'false', on: { input: function (e) { f[key] = e.target.value; } } }));
    };
    return [
      field('pass-1', label, 'pass'), field('pass-2', say('The same password again'), 'again'),
      el('p', { class: 'hint' }, say('10 characters or more, with no space at the start or the end.')),
      el('div', { class: 'actions left' },
        button(f.show ? 'Hide' : 'Show', { id: 'pass-show', 'aria-pressed': f.show ? 'true' : 'false', on: { click: function () { f.show = !f.show; panel.draw(); } } }),
        button('Make one for me', { id: 'pass-make', on: { click: function () { f.pass = f.again = madePassword(); f.show = true; panel.draw(); } } }))
    ];
  }
  function forget(f) { f.pass = ''; f.again = ''; f.show = false; }
  function personPanel() {
    var f = { name: '', shown: '', role: 'viewer', pass: '', again: '', show: false };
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
        send: function () { return { method: 'POST', path: '/auth/users', body: { username: name, displayName: shown, role: role, password: secret } }; },
        why: function (a) { return a.status === 409 ? 'Not saved: that user name is taken. Pick another.' : passwordRefusal(a); },
        kept: function (a) { return a.success === true && peopleNow(function (l) { return l.some(function (u) { return u.username === name && u.role === role; }); }); },
        after: function () { state.lines.people = state.lines.person; state.lines.person = null; panel.close(); }
      }).then(function () { secret = ''; forget(f); if (layers.indexOf(panel) !== -1) panel.draw(); });
    };
    var panel = openPanel({
      title: 'Add a person', focus: 'person-name', closed: function () { forget(f); },
      typed: function () { return !!(tidy(f.name) || tidy(f.shown) || f.pass || f.again || f.role !== 'viewer'); },
      draw: function (layer) {
        return el('form', { class: 'stack-form', 'aria-label': say('Add a person'), on: { submit: function (e) { e.preventDefault(); press(); } } },
          el('div', { class: 'ask' }, el('label', { for: 'person-name' }, say('User name')),
            el('input', { type: 'text', id: 'person-name', class: 'field', value: f.name, maxlength: '32', autocomplete: 'off', name: 'username', autocapitalize: 'none', spellcheck: 'false', on: { input: function (e) {
              var t = e.target, at = t.selectionStart, low = t.value.toLowerCase();
              if (low !== t.value) { t.value = low; try { t.setSelectionRange(at, at); } catch (x) {} }
              f.name = low;
            } } }),
            el('p', { class: 'hint' }, say('What they type to sign in: 2 to 32 small letters, numbers, dots, dashes or underscores, with no spaces.'))),
          el('div', { class: 'ask' }, el('label', { for: 'person-shown' }, say('Name shown on this page')),
            el('input', { type: 'text', id: 'person-shown', class: 'field', value: f.shown, maxlength: '60', autocomplete: 'off', placeholder: say('Gate desk'), on: { input: function (e) { f.shown = e.target.value; } } })),
          el('div', { class: 'ask' }, el('span', { class: 'over' }, say('Role')), choice({ id: 'person-role', label: 'Role', options: ROLES, value: f.role, pick: function (v) { f.role = v; panel.draw(); } })),
          passwordFields(f, layer, say('Password')),
          line('person'),
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.close(); } } }), button('Add', { id: 'save-person', type: 'submit', on: { click: function (e) { if (e && e.preventDefault) e.preventDefault(); press(); } } }, 'primary')));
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
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.close(); } } }), button('Save', { id: 'save-password', type: 'submit', on: { click: function (e) { if (e && e.preventDefault) e.preventDefault(); press(); } } }, 'primary')));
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
    var left = state.resend && (state.resend.changes.length || lookDrafts() || nameTyped() || tidy(state.setName) || Object.keys(state.roleDrafts).length);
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
    if (!isAdmin()) state.roleDrafts = {};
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
      SCREEN_BGS: SCREEN_BGS, SCREEN_BG_PICS_MAX: SCREEN_BG_PICS_MAX
    },
    words: { say: say, languages: LANGUAGES, savedLine: savedLine, notSavedLine: inWords(notSavedLine), outcome: outcome, place: place, dockLists: dockLists, screenProblem: inWords(screenProblem), choicesProblem: inWords(choicesProblem), choicesWords: choicesWords, fileProblem: inWords(fileProblem), fileTypes: fileTypes, fileWords: fileWords, youtubeId: youtubeId, youtubeRef: youtubeRef, adSeconds: adSeconds, adCities: adCities, playWords: playWords, PASSWORD_REFUSED: PASSWORD_REFUSED, USER_NAME: USER_NAME, madePassword: madePassword, NOT_SENT: NOT_SENT, usualLangs: usualLangs, langsOf: langsOf, langsProblem: inWords(langsProblem) },
    colours: { readable: readable, contrast: contrast },
    addresses: { API: API, PICTURES: PICTURES, BOARDS: BOARDS }
  };
});
