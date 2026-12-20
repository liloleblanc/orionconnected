/* ============================================================================
   SETTINGS - one page for every screen at an airport.

   Plain files on an address of their own (settings-site/wrangler.jsonc). All
   the rules about who may change what are on the server; this page only asks.

   FIVE RULES THIS FILE KEEPS (tests/settings-page.test.js holds them):
   1. Nothing from the server is ever written as HTML. Every node is made by
      el() below, and words go in as text.
   2. A change sends its own field and no other, then compares what the server
      kept with what was sent. "Saved" is printed only when they agree.
   3. One press of Esc closes everything that is open, and so does the phone
      Back button. With nothing open, Esc goes back to the board, as the
      button at the top does, and asks first when something is not saved.
   4. Every choice offered is a value the server accepts and a board reads.
   5. A control that cannot reach every screen is not here. No "coming soon".
   ========================================================================== */
(function (root, make) {
  'use strict';
  var page = make(root);
  if (typeof module === 'object' && module && module.exports) module.exports = page;
  else page.start();
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  // ── WHERE THINGS ARE ──────────────────────────────────────────────────────
  // Both addresses are also in _headers: the browser refuses any other.
  var API = 'https://fids-proxy.n-leblanc1984.workers.dev';
  var PICTURES = 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/';
  var BOARDS = 'https://fids.orionconnected.com/';

  // The old staff menu lives on the boards. While settings move here, staff
  // open it from this page on a departures board of the airport picked, with
  // login in the address: the board opens its own sign-in box (the sign-in of
  // this page does not carry over to the boards).
  function oldMenuAddress(code) { return BOARDS + 'fids?ap=' + encodeURIComponent(code) + '&login'; }

  var SESSION_KEY = 'settings_session';
  var AIRPORT_KEY = 'settings_airport';
  // which board this tab was opened from, for as long as the tab is open
  var FROM_KEY = 'settings_from';
  // The boards this page can go back to. An address says one of these names
  // and no more: it is never itself an address to go to.
  var BOARD_PAGES = { fids: 'fids', gids: 'gids', bids: 'bids' };

  // The server keeps each record in a store that takes one write a second.
  // checkMs: how often a page left open asks whether its sign-in still stands.
  // closeMs: how long a tab that was told to close may take to do so.
  var tuning = { writeGapMs: 1100, againMs: 1300, checkMs: 60000, closeMs: 300 };

  // ── WHAT CAN BE CHOSEN ────────────────────────────────────────────────────
  // Every airport whose boards run: FIDS_LIVE_AIRPORTS in fids-core.js.
  var AIRPORTS = [
    ['YXX', 'Abbotsford'], ['AUS', 'Austin'], ['BOS', 'Boston'], ['YYC', 'Calgary'],
    ['CLT', 'Charlotte'], ['YYG', 'Charlottetown'], ['ORD', 'Chicago O\'Hare'], ['YDF', 'Deer Lake'],
    ['DEN', 'Denver'], ['DTW', 'Detroit'], ['DUB', 'Dublin'], ['EDI', 'Edinburgh'],
    ['YEG', 'Edmonton'], ['YMM', 'Fort McMurray'], ['YFC', 'Fredericton'], ['YQX', 'Gander'],
    ['YHZ', 'Halifax'], ['YHM', 'Hamilton'], ['HBA', 'Hobart'], ['IAH', 'Houston Intercontinental'],
    ['YKA', 'Kamloops'], ['MCI', 'Kansas City'], ['YLW', 'Kelowna'], ['LAS', 'Las Vegas'],
    ['LHR', 'London Heathrow'], ['MIA', 'Miami'], ['MSP', 'Minneapolis'], ['YQM', 'Moncton'],
    ['YHU', 'Montréal Métropolitain'], ['YUL', 'Montréal-Trudeau'], ['MSY', 'New Orleans'], ['JFK', 'New York Kennedy'],
    ['LGA', 'New York LaGuardia'], ['EWR', 'Newark'], ['MCO', 'Orlando'], ['YOW', 'Ottawa'],
    ['PHL', 'Philadelphia'], ['PHX', 'Phoenix'], ['PDX', 'Portland, Oregon'], ['YXS', 'Prince George'],
    ['YQB', 'Québec City'], ['RDU', 'Raleigh-Durham'], ['YQR', 'Regina'], ['KEF', 'Reykjavik Keflavik'],
    ['YSJ', 'Saint John'], ['SLC', 'Salt Lake City'], ['SAN', 'San Diego'], ['SFO', 'San Francisco'],
    ['YXE', 'Saskatoon'], ['SEA', 'Seattle'], ['YYT', 'St. John\'s'], ['SYD', 'Sydney, Australia'],
    ['YQY', 'Sydney, Nova Scotia'], ['TPA', 'Tampa'], ['YQT', 'Thunder Bay'], ['YTZ', 'Toronto Billy Bishop'],
    ['YYZ', 'Toronto Pearson'], ['YYJ', 'Victoria'], ['DCA', 'Washington Reagan'], ['IAD', 'Washington Dulles'],
    ['YZF', 'Yellowknife'], ['ZRH', 'Zurich']
  ];
  var HOME_AIRPORT = 'YQM';

  // Orlando draws its own bottom of the board whatever is chosen (fids-earth.js).
  var OWN_FLOOR = { MCO: true };

  // The looks the boards accept (_ALLOWED_THEMES, fids-core.js). `paint` is
  // what flight-display.css and display-overrides.css give each one.
  var THEMES = [
    { value: 'tus-teal', label: 'Teal', paint: { bg: '#0d4d8b', rowOdd: '#1e7eb8', rowEven: '#2da4c4', text: '#ffffff', hdrText: '#ffffff' } },
    { value: 'tus-teal-deep', label: 'Deep teal', paint: { bg: '#0a5563', rowOdd: '#117c8a', rowEven: '#2da4c4', text: '#ffffff', hdrText: '#ffffff' } },
    { value: 'mist', label: 'Mist (light)', paint: { bg: '#c7d2dd', rowOdd: '#e7e3dd', rowEven: '#ddd7d0', text: '#16283c', hdrText: '#ffffff' } },
    { value: 'custom', label: 'Your own colours', paint: null }
  ];
  // The five colours a board paints. Two more are stored beside them, `accent`
  // and `hdr`, which no board draws any more (the header band takes its colours
  // from the airport's logo): they are kept as they were, and not offered.
  var COLOUR_PARTS = [
    { key: 'rowOdd', label: 'First row, third row and so on' },
    { key: 'rowEven', label: 'Second row, fourth row and so on' },
    { key: 'text', label: 'Words in the rows' },
    { key: 'hdrText', label: 'Column titles' },
    { key: 'bg', label: 'Behind the rows, seen when the bottom is Classic' }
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
  // The rows of the departures and arrivals (rowPalette, _fidsAirportRowPal in
  // fids-core.js): the theme's, or the colours of the airport logo.
  var ROW_COLOURS = [
    { value: '', label: 'The theme\'s (usual)' },
    { value: 'airport', label: 'The airport logo\'s' }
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
    ads: ' Pick an airline above to play it.',
    'airport-logo': ' Pick it under Airport, Airport logo.',
    'airline-logo': ' It can be picked in the old staff menu on a board.',
    background: ' It can be picked in the old staff menu on a board.'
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
    if (kind === 'ads') return 'Pictures: PNG, JPEG, WebP or GIF, ' + most + ' MB at most. Videos: MP4 or WebM, ' + LIMITS.video + ' MB at most.';
    var plainSvg = ' An SVG must be a plain drawing: no script, and no link to another file.';
    if (/logo$/.test(kind) && most > LIMITS.svg) return 'A PNG, JPEG, WebP or GIF picture, ' + most + ' MB at most, or an SVG, ' + LIMITS.svg + ' MB at most.' + plainSvg;
    if (/logo$/.test(kind)) return 'A PNG, JPEG, WebP, GIF or SVG picture, ' + most + ' MB at most.' + plainSvg;
    return 'A PNG, JPEG, WebP or GIF picture, ' + most + ' MB at most.';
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

  function airportName(code) {
    for (var i = 0; i < AIRPORTS.length; i++) if (AIRPORTS[i][0] === code) return AIRPORTS[i][1];
    return '';
  }
  function place(code) {
    var n = airportName(code);
    return n ? n + ' (' + code + ')' : String(code || '');
  }
  function airlineName(code) {
    for (var i = 0; i < AIRLINES.length; i++) if (AIRLINES[i][0] === code) return AIRLINES[i][1] + ' (' + code + ')';
    return String(code || '');
  }
  function labelOf(list, value) {
    for (var i = 0; i < list.length; i++) if (list[i].value === value) return list[i].label;
    return '';
  }
  function fontLabel(key) {
    if (!key) return labelOf(FONTS[0].items, 'bricolage');
    for (var i = 0; i < FONTS.length; i++) {
      var l = labelOf(FONTS[i].items, key);
      if (l) return l;
    }
    return 'A font this page does not offer';
  }
  function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function tidy(text) { return String(text == null ? '' : text).replace(/\s+/g, ' ').trim(); }

  function savedLine(where, when) { return 'Saved for ' + where + '. ' + (when || SOON); }

  /** What an answer means. `status` 0 is no answer at all. */
  function outcome(status) {
    if (status >= 200 && status < 300) return 'ok';
    if (status === 401) return 'signed-out';
    if (status === 403) return 'not-admin';
    if (!status) return 'network';
    if (status >= 500) return 'server';
    return 'refused';
  }
  /** The line under a control when a change was not kept. `airport`: the
   *  change was to the look or the screens of this airport, which a Manager
   *  of it may make too. */
  function notSavedLine(status, reason, airport) {
    switch (outcome(status)) {
      case 'signed-out': return 'Not saved: you were signed out. Sign in again; your change is kept and sent again.';
      case 'not-admin': return airport ? 'Not saved: only an Admin, or a Manager of ' + place(airport) + ', can change this.' : 'Not saved: only an Admin can change this.';
      case 'network': return 'Not saved: cannot reach the server. Check the connection, then press Save again.';
      case 'server': return 'Not saved: something went wrong on the server. Try again in a minute.';
      case 'ok': return 'Not saved: the server answered, but it did not keep this change. Try again.';
      default:
        if (status === 413) { reason = tidy(reason).replace(/[.]+$/, ''); return 'Not saved: the file is too big.' + (reason ? ' ' + reason + '.' : ''); }
        // v24251 — a file the server would not take says why, in a sentence
        if (status === 415 && tidy(reason)) { reason = tidy(reason).replace(/[.]+$/, ''); return 'Not saved: ' + reason.charAt(0).toLowerCase() + reason.slice(1) + '.'; }
        if (status === 404) return 'Not saved: it is not there any more. Reload the page.';
        reason = tidy(reason).replace(/[.]+$/, '');
        return 'Not saved: ' + (reason ? 'the server refused it (' + reason + ').' : 'the server refused it.');
    }
  }
  function notReadLine(what, status) {
    switch (outcome(status)) {
      case 'not-admin': return 'Only an Admin can see ' + what + '.';
      case 'network': return 'Cannot read ' + what + ': the server cannot be reached.';
      default: return 'Cannot read ' + what + ': something went wrong on the server.';
    }
  }

  function when(value) {
    var t = typeof value === 'number' ? value : Date.parse(value || '');
    if (!isFinite(t) || !t) return '';
    try {
      return new Date(t).toLocaleString('en-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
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
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
    return (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB';
  }
  /** Why a file cannot be used for this kind (fileTypes), or ''. The server
   *  looks at the file itself too, and says why it refuses one. */
  function fileProblem(file, kind) {
    if (!file) return 'Choose a file first.';
    var logo = /logo$/.test(kind), video = VIDEO_TYPES.indexOf(file.type) !== -1;
    if (video && kind !== 'ads') return (logo ? 'A logo' : 'A background') + ' must be a picture.';
    if (file.type === SVG_TYPE && !logo) return 'An SVG picture can only be a logo.';
    if (fileTypes(kind).indexOf(file.type) === -1) {
      return logo ? 'A logo must be a PNG, JPEG, WebP, GIF or SVG picture.' : kind === 'ads' ? 'Use a PNG, JPEG, WebP or GIF picture, or an MP4 or WebM video.' : 'A background must be a PNG, JPEG, WebP or GIF picture.';
    }
    var most = kind === 'logo' ? LIMITS.logo : video ? LIMITS.video : file.type === SVG_TYPE ? LIMITS.svg : LIMITS.image;
    if (file.size > most * 1048576) return 'That file is ' + fileSize(file.size) + '. The most is ' + most + ' MB.';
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
  function roleLabel(role) { return labelOf(ROLES, role) || 'User'; }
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
  function fresh() {
    return {
      session: null, airport: HOME_AIRPORT, section: 'look',
      config: {}, drafts: {}, lines: {},
      screens: {}, dock: {}, library: {}, ads: {}, people: {}, fonts: {}, logos: {},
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
        report(change, part ? part[0] : 'ok', part ? part[1] : change.words || savedLine(change.where, change.when));
        if (change.after) change.after();
        draw();
        return true;
      }, function (e) {
        var s = e instanceof Trouble ? e.status : 0;
        if (outcome(s) === 'signed-out') { signedOut(change); return false; }
        report(change, 'bad', 'The server took the change, but this page could not read it back. Reload the page to check.');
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

  function button(label, props, extraClass) {
    var p = props || {};
    p.type = p.type || 'button';
    p.class = 'btn' + (extraClass ? ' ' + extraClass : '');
    return el('button', p, label);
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
    fill(node, [mark ? el('span', { class: 'mark' }, mark) : null, el('span', {}, now.text)]);
  }
  // A panel's line, and the line of the section it was opened from.
  var HOMES = { screen: 'screens', item: 'library', playback: 'library', flights: 'library', file: 'library', youtube: 'library', 'ads-add': 'ads', 'drop-set': 'colours', many: 'font', person: 'people', password: 'people', airports: 'people' };
  /** The result of a save, under its control; when that is in a panel that
   *  has closed since (Esc, Back, Cancel), on the section's own line too. */
  function report(change, kind, text) {
    say(change.line, kind, text);
    var home = HOMES[change.line];
    if (!home || kind === 'busy' || byId('line-' + change.line)) return;
    if (kind === 'bad' && change.what && /^Not (saved|sent): /.test(text)) text = change.what + ': ' + text.charAt(0).toLowerCase() + text.slice(1);
    say(home, kind, text);
  }
  function say(key, kind, text) {
    if (!key) return;
    state.lines[key] = text ? { kind: kind, text: text } : null;
    var node = byId('line-' + key);
    if (node) paintLine(node, state.lines[key]);
    var a = byId('announcer');
    if (a && text) a.textContent = text;
  }

  /** One of a few, as a row of big buttons. */
  function choice(o) {
    return el('div', { class: 'segments' + (o.stack ? ' stack' : ''), role: 'radiogroup', 'aria-label': o.label },
      o.options.map(function (opt, i) {
        var id = o.id + '-' + i, on = opt.value === o.value;
        return el('label', { class: 'segment' + (on ? ' on' : '') + (o.disabled ? ' off' : ''), for: id },
          el('input', { type: 'radio', id: id, name: o.id, checked: on, disabled: !!o.disabled, on: { change: function () { o.pick(opt.value); } } }),
          on ? icon('tick') : null, el('span', {}, opt.label));
      }));
  }

  function card(title, boards, kids, id) {
    return el('section', { class: 'card', id: id, 'aria-label': title },
      el('h2', {}, title),
      boards ? el('p', { class: 'boards' }, 'Changes: ' + boards + '.') : null,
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

  /** A panel in the middle of the page. draw(panel) gives its contents. */
  function openPanel(o) {
    var from = doc.activeElement && doc.activeElement.id;
    var body = el('div', { class: 'panel-body' });
    var layer = { modal: true, from: from };
    var titleId = 'panel-title-' + (layers.length + 1);
    var close = el('button', { type: 'button', class: 'x', 'aria-label': 'Close', on: { click: function () { closeLayer(layer); } } }, icon('close'));
    var box = el('div', { class: 'panel' + (o.wide ? ' wide' : '') + (o.small ? ' small' : ''), role: o.small ? 'alertdialog' : 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
      el('div', { class: 'panel-head' }, el('h2', { id: titleId }, o.title), close), body);
    layer.node = el('div', { class: 'shade', on: { pointerdown: function (e) { if (e.target === layer.node) closeAll(); } } }, box);
    layer.closed = o.closed;
    // something filled in and not saved: leaving the page asks first (unsaved)
    layer.typed = o.typed;
    layer.draw = function () { keepPlace(function () { fill(body, o.draw(layer)); }); };
    layer.close = function () { closeLayer(layer); };
    byId('layers').appendChild(layer.node);
    openLayer(layer);
    layer.draw();
    var first = o.focus && byId(o.focus);
    (first || close).focus();
    return layer;
  }

  /** Asks before something that takes things away. */
  function question(o) {
    openPanel({
      title: o.title, small: true, focus: 'answer-no',
      draw: function (panel) {
        return [
          [].concat(o.body).map(function (t) { return el('p', {}, t); }),
          el('div', { class: 'actions' },
            button(o.no || (o.yes ? 'Cancel' : 'Close'), { id: 'answer-no', on: { click: function () { panel.close(); } } }),
            // with no yes, it only tells why not (v24247)
            o.yes ? button(o.yes, { id: 'answer-yes', on: { click: function () { if (o.keepOthers) panel.close(); else closeAll(); o.run(); } } }, o.plain ? 'primary' : 'danger') : null)
        ];
      }
    });
  }

  /** Type a name or a code, pick from the list. Used for airports and airlines. */
  function finder(o) {
    var typed = '', at = 0, layer = null;
    var list = el('ul', { class: 'found', id: o.id + '-list', role: 'listbox', 'aria-label': o.label, hidden: true });
    var input = el('input', {
      type: 'text', id: o.id, class: 'field', autocomplete: 'off', spellcheck: 'false', role: 'combobox',
      'aria-expanded': 'false', 'aria-controls': o.id + '-list', 'aria-label': o.label, placeholder: o.hint, disabled: !!o.disabled,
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
        var name = fold(op[1]), code = fold(op[0]);
        if (code === words) exact.push(op);
        else if (name.indexOf(words) === 0 || code.indexOf(words) === 0) starts.push(op);
        else if (name.indexOf(words) !== -1 || (name + ' (' + code + ')').indexOf(words) !== -1) within.push(op);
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
        }, el('span', {}, op[1] || 'Use this code'), el('span', { class: 'code' }, op[0]));
      }) : el('li', { class: 'none' }, o.none || 'Nothing by that name or code.'));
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
        el('div', { class: 'brand' }, el('span', { class: 'brand-mark' }, icon('brand')), el('span', { class: 'brand-word' }, 'Settings')),
        finder({
          id: 'airport', class: 'airport', label: 'Airport', hint: 'Type a name or code', shown: place(state.airport),
          options: AIRPORTS, none: 'No airport of ours by that name or code.', pick: changeAirport
        }),
        el('div', { class: 'top-right' },
          el('a', { id: 'old-menu-top', class: 'old-menu', href: oldMenuAddress(state.airport), target: '_blank', rel: 'noopener noreferrer', title: 'Opens a departures board of ' + place(state.airport) + ' in a new tab, where you sign in again' }, 'Old staff menu'),
          el('span', { class: 'who' }, el('span', { class: 'who-words' }, 'Signed in as '), el('b', {}, who.shown || who.name), ' (' + roleLabel(who.role) + ')'),
          button('Sign out', { id: 'sign-out', on: { click: signOut } }, 'on-navy'))),
      el('div', { class: 'under' },
        el('nav', { id: 'nav', class: 'nav', 'aria-label': 'Sections' }),
        el('main', { id: 'main', tabindex: '-1' }))
    ]);
    draw();
  }

  function drawNav() {
    var here = sectionOf(state.section);
    fill(byId('nav'), [
      el('button', { type: 'button', class: 'nav-open', id: 'nav-open', 'aria-expanded': navLayer ? 'true' : 'false', on: { click: toggleNav } },
        icon(here.id), el('span', {}, here.label), el('span', { class: 'nav-hint' }, 'Sections'), icon('down')),
      el('ul', { class: navLayer ? 'open' : '' }, SECTIONS.map(function (s) {
        var on = s.id === state.section;
        return el('li', {}, el('button', {
          type: 'button', id: 'nav-' + s.id, class: on ? 'on' : '', 'aria-current': on ? 'page' : null,
          on: { click: function () { goTo(s.id); } }
        }, el('span', { class: 'tile' }, icon(s.id)), el('span', { class: 'nav-words' }, el('b', {}, s.label), el('span', {}, s.sub))));
      }).concat(el('li', { class: 'nav-old' },
        el('p', { id: 'old-menu-note' }, 'Some choices still live in the old staff menu on the boards while things move.'),
        el('p', {}, el('a', { id: 'old-menu', href: oldMenuAddress(state.airport), target: '_blank', rel: 'noopener noreferrer' }, 'Open the old staff menu'), ' on a board of ' + place(state.airport) + '. You sign in again there.'))))
    ]);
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
  function setNameTyped() { return !!tidy(state.setName) && canHere() && now('theme') === 'custom'; }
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
      el('span', {}, '\u2190 Back to the board'), el('kbd', { 'aria-hidden': 'true' }, 'Esc'));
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
      state.airport = code; state.drafts = {}; state.lines = {}; state.allSets = false; state.nameDraft = null; state.setName = '';
      try { root.localStorage.setItem(AIRPORT_KEY, code); } catch (e) {}
      buildApp();
      loadSection(false);
      draw();
    };
    if (!airportUnsaved()) { go(); return; }
    question({
      title: 'Leave without saving?', plain: true,
      body: 'You picked or typed something for ' + place(state.airport) + ' and did not save it. It is lost if you change airport now.',
      no: 'Stay here', yes: 'Leave without saving', run: go
    });
  }
  function redrawTop() { var f = byId('airport'); if (f) f.value = place(state.airport); }

  function draw() {
    if (!state.session || !byId('main')) return;
    var here = sectionOf(state.section);
    keepPlace(function () { drawNav(); fill(byId('main'), here.view()); });
    doc.title = here.label + ', ' + place(state.airport) + ' - Settings';
    // A list that had dropped down from what was just drawn over is gone.
    layers.filter(function (l) { return l.within && !doc.contains(l.within); }).forEach(closeLayer);
    layers.slice().forEach(function (l) { if (l.draw) l.draw(); });
  }

  /** `may`: what the person signed in may do here; `who`: who can, when they cannot. */
  function heading(title, words, may, who) {
    return [
      el('h1', {}, title),
      words ? el('p', { class: 'lede' }, words) : null,
      may ? null : lookOnly(who || 'an Admin')
    ];
  }
  /** The one line that says why nothing here can be changed. */
  function lookOnly(who) {
    var u = state.session.user, mine = myAirports(), manager = u.role === 'operator';
    return el('p', { class: 'notice' }, 'You can look here, but not change anything: only ' + who + ' can. You are signed in as ' + aRole(u.role) +
      (manager ? (mine.length ? ' of ' + mine.map(place).join(', ') : ', with no airport yet') : '') + '.' +
      (manager ? ' On a screen you are signed in on, you can still change its gate and the status of a flight.' : ''));
  }
  function managerOf(code) { return 'an Admin, or a Manager of ' + place(code) + ','; }
  /** Loading, or why it could not be read, with a way to try again. */
  function waiting(box, what, again) {
    if (box && box.failed) {
      return el('div', { class: 'card' }, el('p', { class: 'line bad' }, el('span', { class: 'mark' }, icon('warn')), el('span', {}, notReadLine(what, box.status))),
        outcome(box.status) === 'not-admin' ? null : el('div', { class: 'actions left' }, button('Try again', { on: { click: function () { again(true); draw(); } } })));
    }
    return el('div', { class: 'card' }, el('p', { class: 'quiet' }, 'Reading ' + what + '...'));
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
    theme: storedTheme,
    customColors: function (cfg) { return fullColours(cfg.customColors, paintOf(storedTheme(cfg) === 'custom' ? 'tus-teal' : storedTheme(cfg))); },
    font: function (cfg) { return cfg.font ? String(cfg.font) : 'bricolage'; },
    logoSize: function (cfg) { return pick(ROW_SIZES, cfg.logoSize || ''); },
    hideAirlinePrefix: function (cfg) { return cfg.hideAirlinePrefix === true; },
    airlineStyle: function (cfg) { return pick(AIRLINE_COLUMN, cfg.airlineStyle); },
    hideWeather: function (cfg) { return cfg.hideWeather === true; },
    wxIcons: function (cfg) { return pick(WEATHER_ICONS, cfg.wxIcons || ''); },
    floor: function (cfg) { return pick(FLOORS, cfg.floor || ''); },
    rowPalette: function (cfg) { return pick(ROW_COLOURS, cfg.rowPalette || ''); },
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
    var change = airportChange(line, code, body, where + ' at ' + place(code));
    var done = change.done;
    change.done = function (a) {
      done(a);
      if (state.airport !== code) return;
      // A newer pick made while this one was being sent stays a draft.
      fields.forEach(function (f) { if (f in state.drafts && sameThing(state.drafts[f], LOOK[f](stored()))) delete state.drafts[f]; });
      // a built-in look saved: an own-colours pick under it is not waiting to be saved
      if (body.theme && body.theme !== 'custom' && !body.customColors && LOOK.theme(stored()) === body.theme) delete state.drafts.customColors;
    };
    return save(change);
  }
  /** Save and Put it back, only while there is something to save. */
  function saveBar(key, fields, press) {
    return el('div', { class: 'save' },
      canHere() && isDraft(fields) ? el('div', { class: 'actions left' },
        button('Save', { id: 'save-' + key, on: { click: press } }, 'primary'),
        button('Put it back', { id: 'back-' + key, on: { click: function () { dropDraft(fields); state.lines[key] = null; draw(); } } }),
        el('span', { class: 'not-yet' }, 'Not saved yet')) : null,
      line(key));
  }
  function simpleCard(o) {
    return card(o.title, o.boards, [
      o.ask ? el('p', { class: 'boards' }, o.ask) : null,
      choice({ id: o.key, label: o.ask || o.title, options: o.options, value: now(o.field), disabled: !canHere(), stack: o.stack, pick: function (v) { pickLook(o.field, v, o.key); } }),
      o.hint ? el('p', { class: 'hint' }, o.hint) : null,
      saveBar(o.key, [o.field], function () { saveLook(o.key, [o.field], o.where || TABLE_BOARDS); })
    ], 'card-' + o.key);
  }

  function lookView() {
    var here = airportName(state.airport), box = state.config[state.airport];
    var top = heading('Look: every board at ' + here, canHere()
      ? 'Pick something, see it in the sample, then press Save. Nothing changes on a TV before that.'
      : 'How the boards at ' + place(state.airport) + ' are set.', canHere(), managerOf(state.airport));
    if (!ready(box)) return [top, waiting(box, 'the look of ' + place(state.airport), loadConfig)];
    return [top, el('div', { class: 'look' },
      el('div', { class: 'sample-side' }, sampleCard()),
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
          ? card('Bottom of the board', '', [el('p', { class: 'quiet' }, here + ' has a bottom of its own, so there is nothing to choose.')])
          : simpleCard({ key: 'floor', title: 'Bottom of the board', boards: 'departures and arrivals', field: 'floor', options: FLOORS, hint: 'Earth, now is the planet as it is at this minute, with today\'s flights. Classic is the earlier picture.' }),
        tickerCard()))];
  }

  // v24234 — THE NIGHT LOOK, for every departures and arrivals board of the
  // airport: off, or one look by day and one by night, each from a time of
  // the airport. The boards read the time where the airport is, whatever
  // the clock of the TV says, and switch within a minute of it.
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
            if (!CLOCK.test(v)) { say('night', 'bad', 'A time is hours and minutes, like 07:00.'); return; }
            part(k, v);
          } }
        }));
    };
    return card('Night look', 'departures and arrivals', [
      choice({ id: 'night-on', label: 'Night look', options: DAY_NIGHT_ON, value: dn.enabled, disabled: !admin, stack: true, pick: function (v) { part('enabled', v); } }),
      dn.enabled ? [
        el('h3', {}, 'By day'),
        choice({ id: 'day-look', label: 'Look by day', options: DAY_NIGHT_LOOKS, value: dn.day, disabled: !admin, pick: function (v) { part('day', v); } }),
        clock('dayStart', 'day-start', 'Day starts at'),
        el('h3', {}, 'By night'),
        choice({ id: 'night-look', label: 'Look by night', options: DAY_NIGHT_LOOKS, value: dn.night, disabled: !admin, pick: function (v) { part('night', v); } }),
        clock('nightStart', 'night-start', 'Night starts at'),
        el('p', { class: 'hint' }, 'The times are the time at ' + place(state.airport) + ', whatever the clock of the TV says. The boards switch within a minute.'),
        dn.day === 'custom' || dn.night === 'custom' ? el('p', { class: 'hint' }, 'Your own colours are the ones saved in Colours.') : null,
        dn.dayStart === dn.nightStart ? el('p', { class: 'hint strong' }, 'The day and the night start at the same time. Change one of them.') : null
      ] : el('p', { class: 'hint' }, 'The boards keep the look chosen in Colours, day and night.'),
      saveBar('night', ['dayNight'], function () {
        var d = now('dayNight');
        if (d.enabled && d.dayStart === d.nightStart) { say('night', 'bad', 'The day and the night cannot start at the same time.'); return; }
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
          el('span', {}, el('b', {}, m.label), m.more ? el('span', {}, m.more) : null)));
      })),
      el('p', { class: 'hint' }, on.length ? count(on.length, 'message', 'messages') + ' ticked.' : 'None ticked: the bar shows the usual lines only.'),
      el('p', { class: 'hint' }, 'Each message is written in all nine languages of the boards. A board shows it in its own languages, before the usual lines. Gate and baggage screens do not show these messages.'),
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
  /** The names of some languages in order, each in its own language. */
  function langNames(list) {
    var named = function (v) {
      var l = BOARD_LANGS.filter(function (x) { return x.value === v; })[0];
      return el('span', { lang: v, dir: l.dir }, l.label);
    };
    return list.length === 1 ? [named(list[0]), ' only'] : [named(list[0]), ', then ', named(list[1])];
  }
  /** What is wrong with a pick of languages for an airport, or ''. */
  function langsProblem(list, code) {
    if (list.length > 1 && list[0] === list[1]) return 'Pick two different languages, or one.';
    if (list.length && isQuebec(code) && list[0] !== 'fr') return 'At a Québec airport French is one of the two languages, and comes first.';
    return '';
  }
  function langsCard() {
    var code = state.airport, on = now('langs'), may = canHere(), quebec = isQuebec(code), usual = usualLangs(code);
    var main = on[0] || '', second = on[1] || '';
    var menu = function (id, label, value, options, pick) {
      var box = el('select', { id: id, class: 'field', disabled: !may, 'aria-label': label + ' of the boards', on: { change: function (e) { pick(e.target.value); } } }, options);
      box.value = value;
      return el('div', { class: 'ask' }, el('label', { for: id }, label), box);
    };
    // in Québec the main language is French; one kept from before that is
    // not is still shown, so the page says what the boards do
    var mains = BOARD_LANGS.filter(function (l) { return !quebec || l.value === 'fr' || l.value === main; });
    var shown = on.length ? on : usual;
    return card('Board languages', 'departures and arrivals with the scrolling bar, gates, baggage and air traffic', [
      el('div', { class: 'pair' },
        menu('langs-main', 'Main language', main, [el('option', { value: '' }, 'The usual ones')].concat(mains.map(langOption)), function (v) {
          // the second language made the main one swaps places with it
          var other = v === second ? main : second;
          pickLook('langs', v ? [v].concat(other && other !== v ? [other] : []) : [], 'langs');
        }),
        // a second language once there is a main one (a list that does
        // nothing is never shown)
        main ? menu('langs-second', 'Second language', second, [el('option', { value: '' }, 'None')].concat(BOARD_LANGS.filter(function (l) { return l.value !== main; }).map(langOption)), function (v) {
          pickLook('langs', v ? [main, v] : [main], 'langs');
        }) : null),
      el('p', { class: 'big-line' }, 'The boards show ', langNames(shown), '.'),
      on.length ? null : el('p', { class: 'hint' }, 'None picked: these are the usual languages of ' + place(code) + '.'),
      quebec ? el('p', { class: 'hint strong' }, place(code) + ' is in Québec: French is always one of the two languages, and comes first.') : null,
      el('p', { class: 'hint' }, 'A TV with its own languages (its Choices in the Screens list) keeps them, and the address of a board can still set them. A board where staff picked languages in the menu on that board keeps those too.'),
      el('p', { class: 'hint' }, 'A TV playing a Display Studio design shows the TV\'s own languages, or else those of the design.'),
      el('p', { class: 'hint' }, 'Phones show one language: the phone\'s own, or the one its passenger picks.'),
      saveBar('langs', ['langs'], function () {
        var list = now('langs'), problem = langsProblem(list, code);
        if (problem) { say('langs', 'bad', problem); return; }
        saveLook('langs', ['langs'], 'the boards', { langs: list.length ? list : null });
      })
    ], 'card-langs');
  }

  function swatch(paint) {
    var words = readable(paint.text, paint.rowOdd);
    return el('span', { class: 'swatch', colours: { '--bg': paint.bg, '--odd': paint.rowOdd, '--even': paint.rowEven, '--ink': words }, 'aria-hidden': 'true' },
      el('i'), el('i'), el('i'), el('i'));
  }
  function chip(o) {
    return el('label', { class: 'chip' + (o.on ? ' on' : '') + (canHere() ? '' : ' off'), for: o.id },
      el('input', { type: 'radio', id: o.id, name: 'colours', checked: o.on, disabled: !canHere(), on: { change: o.pick } }),
      swatch(o.paint), el('span', { class: 'chip-name' }, o.label), o.on ? el('span', { class: 'badge' }, icon('tick')) : null);
  }
  function coloursCard() {
    var theme = now('theme'), colours = now('customColors'), sets = presetsOf(stored()), admin = canHere();
    var clear = function () { state.lines.colours = null; };
    // A set is the one in use when the five colours a board draws are the same.
    var drawn = function (c) { return COLOUR_PARTS.map(function (part) { return c[part.key]; }); };
    var match = theme === 'custom' ? sets.filter(function (p) { return sameThing(drawn(fullColours(p.colors, paintOf(''))), drawn(colours)); })[0] : null;
    var shown = state.allSets ? sets : sets.slice(0, 8);
    if (match && shown.indexOf(match) === -1) shown = shown.concat(match);
    return card('Colours', 'departures and arrivals', [
      el('div', { class: 'chips' }, THEMES.map(function (t) {
        return chip({
          id: 'theme-' + t.value, label: t.label, paint: t.paint || colours, on: theme === t.value && !match,
          pick: function () {
            clear();
            // a built-in look has its own colours: an own-colours pick no longer applies
            if (t.value !== 'custom') delete state.drafts.customColors;
            pickLook('theme', t.value);
          }
        });
      })),
      theme === 'custom' ? el('div', { class: 'own' },
        COLOUR_PARTS.map(function (part) { return colourField(part, colours, admin); }),
        admin ? nameSet(colours) : null) : null,
      sets.length ? el('div', { class: 'sets' },
        el('h3', {}, 'Your colour sets at ' + airportName(state.airport)),
        el('div', { class: 'chips' }, shown.map(function (p, i) {
          return chip({
            id: 'set-' + i, label: tidy(p.name) || 'No name', paint: fullColours(p.colors, paintOf('')), on: p === match,
            pick: function () {
              clear();
              var c = fullColours(p.colors, paintOf(''));
              delete state.drafts.customColors; delete state.drafts.theme;
              if (!sameThing(c, LOOK.customColors(stored()))) state.drafts.customColors = c;
              if (LOOK.theme(stored()) !== 'custom') state.drafts.theme = 'custom';
              draw();
            }
          });
        })),
        el('div', { class: 'actions left' },
          sets.length > 8 ? button(state.allSets ? 'Show fewer' : 'Show all ' + sets.length, { id: 'all-sets', on: { click: function () { state.allSets = !state.allSets; draw(); } } }) : null,
          admin ? button('Remove a set', { id: 'remove-sets', on: { click: openSets } }) : null)) : null,
      el('h3', {}, 'Row colours'),
      choice({ id: 'row-colours', label: 'Row colours', options: ROW_COLOURS, value: now('rowPalette'), disabled: !admin, pick: function (v) { clear(); pickLook('rowPalette', v); } }),
      // What the board does (_fidsRowPalRefusal, _fidsRowPalPlan in
      // fids-core.js): a colour that reads as a flight status or as a past
      // flight never paints a row; with only those, the column titles alone
      // take a status colour, and a logo of greys changes nothing.
      el('p', { class: 'hint' }, 'The airport logo\'s: the rows take a colour of the logo, made dark so the words read.'),
      el('p', { class: 'hint' }, 'Red, orange, yellow, brown, olive, wine and plum are never used for the rows, because they read as a flight status (red means Cancelled). When the logo has no other colour, the rows keep the theme\'s colours and only the column titles take the logo colour. A black, white or grey logo leaves the board as it is.'),
      now('rowPalette') === 'airport' && !logoUrl() ? el('p', { class: 'hint strong' }, airportName(state.airport) + ' has no logo now, so the rows keep the theme\'s colours.') : null,
      el('p', { class: 'hint' }, 'The band across the top takes its colours from the airport\'s logo. Gate and baggage screens keep their own look.'),
      saveBar('colours', ['theme', 'customColors', 'rowPalette'], function () {
        // Only what was picked is sent. Own colours are the look and its
        // colours together: a board told "custom" without them draws Teal.
        var body = {}, t = now('theme');
        if (isDraft(['theme', 'customColors'])) {
          body.theme = t;
          if (t === 'custom') body.customColors = now('customColors');
        }
        if ('rowPalette' in state.drafts) body.rowPalette = state.drafts.rowPalette;
        saveLook('colours', ['theme', 'customColors', 'rowPalette'], TABLE_BOARDS, body);
      })
    ], 'card-colours');
  }
  function colourField(part, colours, admin) {
    var id = 'colour-' + part.key;
    var set = function (v) {
      v = hex(v);
      if (!v) { say('colours', 'bad', 'A colour is # and six letters or numbers, like #0d4d8b.'); return; }
      var next = {};
      COLOUR_KEYS.forEach(function (k) { next[k] = k === part.key ? v : colours[k]; });
      pickLook('customColors', next, 'colours');
    };
    return el('div', { class: 'colour' },
      el('input', { type: 'color', id: id, value: colours[part.key], disabled: !admin, 'aria-label': part.label + ', pick a colour', on: { change: function (e) { set(e.target.value); } } }),
      el('label', { for: id + '-code' }, part.label),
      el('input', { type: 'text', id: id + '-code', class: 'field code', value: colours[part.key], maxlength: '7', spellcheck: 'false', autocomplete: 'off', disabled: !admin, on: { change: function (e) { set(tidy(e.target.value).replace(/^([0-9a-f]{6})$/i, '#$1')); } } }));
  }
  function nameSet(colours) {
    var field;
    var press = function () {
      var name = tidy(field.value).slice(0, 40), taken = setCalled(presetsOf(stored()), name);
      if (!name) { say('sets', 'bad', 'Give the set a name first.'); field.focus(); return; }
      // v24247 — one name, one set
      if (taken) { say('sets', 'bad', 'There is a set called "' + tidy(taken.name) + '" already. Give this one another name.'); field.focus(); return; }
      keepSet(name, colours);
    };
    field = el('input', { type: 'text', id: 'set-name', class: 'field', maxlength: '40', placeholder: 'Name, like Night', 'aria-label': 'Name of the set', value: state.setName || '', on: { input: function () { state.setName = field.value; }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); press(); } } } });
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
  function keepSet(name, colours) {
    var made = Date.now(), set = { id: 'p_' + made + '_' + Math.random().toString(36).slice(2, 6), name: name, colors: colours, savedAt: made };
    setsChange('sets', 'Kept as "' + name + '" for ' + place(state.airport) + '. The boards do not change until you press Save.',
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
          el('p', { class: 'quiet' }, 'This takes a set off the list for ' + place(state.airport) + '. The colours on the boards stay as they are.'),
          // v24247 — the repeats, all at once, with one question
          repeats ? el('div', { class: 'actions left' }, button('Remove the repeated sets (' + repeats + ')', { id: 'drop-repeats', on: { click: function () { dropRepeats(repeats); } } }, 'quiet-danger')) : null,
          repeats ? el('p', { class: 'hint' }, 'A repeated set has the same name and the same colours as a set above it in the list. The first of each stays.') : null,
          line('drop-set'),
          sets.length ? el('ul', { class: 'rows' }, sets.map(function (p, i) {
            return el('li', {}, swatch(fullColours(p.colors, paintOf(''))),
              el('span', { class: 'row-words' }, el('b', {}, tidy(p.name) || 'No name'), p.savedAt ? el('span', {}, 'Kept ' + when(Number(p.savedAt))) : null),
              button('Remove', { id: 'drop-' + i, 'aria-label': 'Remove ' + (tidy(p.name) || 'this set'), on: { click: function () { dropSet(p); } } }, 'quiet-danger'));
          })) : el('p', {}, 'There are no sets.')
        ];
      }
    });
  }
  function dropRepeats(n) {
    question({
      title: 'Remove ' + count(n, 'repeated set', 'repeated sets') + '?', keepOthers: true, yes: 'Remove them',
      body: ['Each has the same name and the same colours as a set above it in the list. The first of each stays.', 'They cannot be brought back. The boards do not change.'],
      run: function () {
        setsChange('drop-set', 'Removed the repeated sets from ' + place(state.airport) + '. The first of each stays.',
          withoutRepeats, function (list) { return repeatsIn(list) === 0; }, null, 'Removing the repeated sets');
      }
    });
  }
  function dropSet(p) {
    var name = tidy(p.name) || 'No name';
    question({
      title: 'Remove "' + name + '"?', body: 'It cannot be brought back. The boards do not change.', yes: 'Remove it', keepOthers: true,
      run: function () {
        setsChange('drop-set', 'Removed "' + name + '" from ' + place(state.airport) + '.',
          function (list) { return list.filter(function (x) { return !x || x.id !== p.id; }); },
          function (list) { return !list.some(function (x) { return x.id === p.id; }); }, null, 'Removing the set "' + name + '"');
      }
    });
  }

  function fontItem(key) {
    for (var i = 0; i < FONTS.length; i++) for (var j = 0; j < FONTS[i].items.length; j++) if (FONTS[i].items[j].value === key) return FONTS[i].items[j];
    return null;
  }
  function fontMenu(id, value, disabled, change) {
    var known = !!fontItem(value);
    var menu = el('select', { id: id, class: 'field', disabled: disabled, 'aria-label': 'Font', on: { change: function () { change(menu.value); } } },
      known ? null : el('option', { value: value }, 'Another font (kept until you pick one here)'),
      FONTS.map(function (g) {
        return el('optgroup', { label: g.group }, g.items.map(function (f) { return el('option', { value: f.value }, f.label); }));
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
          el('p', { class: 'quiet' }, 'Changes every board at the airports you tick: departures, arrivals, gates and baggage.'),
          el('label', { class: 'over', for: 'many-font' }, 'Font'),
          fontMenu('many-font', font, false, function (v) { font = v; panel.draw(); }),
          el('div', { class: 'between' }, el('b', {}, count(codes.length, 'airport ticked', 'airports ticked')),
            el('span', { class: 'actions' }, button('Tick all', { id: 'tick-all', on: { click: function () { all(true); } } }), button('Clear', { id: 'tick-none', on: { click: function () { all(false); } } }))),
          el('ul', { class: 'ticks' }, AIRPORTS.map(function (a) {
            var c = a[0], now = plainObject(have[c]);
            return el('li', {}, el('label', {}, el('input', { type: 'checkbox', id: 'tick-' + c, checked: !!chosen[c], on: { change: function (e) { if (e.target.checked) chosen[c] = true; else delete chosen[c]; panel.draw(); } } }),
              el('span', {}, el('b', {}, place(c)), el('span', {}, now.error ? 'Cannot be read' : fontLabel(now.font)))));
          })),
          last ? el('p', { class: 'hint' }, 'Last time: ' + fontLabel(last.font) + ' at ' + count(Number(last.count) || 0, 'airport', 'airports') + ', ' + when(last.at) + (last.undone ? '. It was undone.' : '.')) : null,
          line('many'),
          state.fontRetry ? el('div', { class: 'actions left' }, button('Try again at ' + state.fontRetry.codes.join(', '), { id: 'retry-fonts', on: { click: function () { putFonts(state.fontRetry.font, state.fontRetry.codes, true); } } })) : null,
          el('div', { class: 'actions foot' },
            last && !last.undone ? button('Undo the last one', { id: 'undo-fonts', on: { click: function () { undoFonts(last); } } }) : null,
            button('Put this font at ' + count(codes.length, 'airport', 'airports'), { id: 'put-fonts', disabled: !codes.length, on: { click: function () { putFonts(font, codes, false, untick); } } }, 'primary'))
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
      else failed.push({ code: c, why: r ? tidy(r.error).slice(0, 60) : 'no answer' });
    });
    return { changed: changed, failed: failed };
  }
  function putFonts(font, codes, retry, sent) {
    question({
      title: (retry ? 'Try again at ' : 'Change the font at ') + count(codes.length, 'airport', 'airports') + '?', plain: true, keepOthers: true,
      body: ['Font: ' + fontLabel(font) + '.', 'At: ' + codes.map(airportName).join(', ') + '.',
        retry ? 'Undo will then cover ' + (codes.length === 1 ? 'this airport' : 'these ' + codes.length + ' airports') + ' only, not the ones changed before.' : 'You can undo it here afterwards.'],
      yes: retry ? 'Try again' : 'Change the font',
      run: function () {
        save({
          line: 'many', record: 'fonts', what: 'The font at many airports', where: 'every screen at ' + count(codes.length, 'airport', 'airports'),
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
            var not = 'Not changed: ' + r.failed.map(function (f) { return f.code + (f.why ? ' (' + f.why + ')' : ''); }).join(', ') + '.';
            return ['bad', (r.changed.length ? 'Changed at ' + r.changed.length + ' of ' + codes.length + ': ' + r.changed.join(', ') + '. ' + SOON + ' ' : 'Changed at none of the ' + codes.length + '. ') + not];
          }
        }).then(function (ok) { if (!ok) loadFonts(true); });
      }
    });
  }
  function undoFonts(last) {
    question({
      title: 'Undo the last font change?', plain: true, keepOthers: true,
      body: ['The ' + count(Number(last.count) || 0, 'airport goes', 'airports go') + ' back to the font each had before.', 'An airport whose font was changed since then keeps the newer one.'],
      yes: 'Undo it',
      run: function () {
        save({
          line: 'many', record: 'fonts', words: 'Undone. ' + SOON, busy: 'Undoing...',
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
  var SAMPLE_FLIGHTS = [
    ['Air Canada', 'AC', '1606', 'Toronto', '14:05', 'On time'],
    ['Porter', 'PD', '2294', 'Ottawa', '14:40', 'Boarding'],
    ['WestJet', 'WS', '813', 'Calgary', '15:20', 'On time'],
    ['Air Canada', 'AC', '8996', 'Montréal', '16:10', 'On time'],
    ['Flair', 'F8', '602', 'Toronto', '16:45', 'On time'],
    ['Porter', 'PD', '2296', 'Toronto', '17:30', 'On time']
  ];
  function sampleCard() {
    var theme = now('theme'), paint = theme === 'custom' ? now('customColors') : paintOf(theme);
    var f = fontItem(now('font')), size = now('logoSize'), px = ROW_SIZES.filter(function (s) { return s.value === size; })[0].px;
    var hideCode = now('hideAirlinePrefix'), logoOnly = now('airlineStyle') === 'emblem', noWeather = now('hideWeather');
    // Only a custom palette goes through the boards' legibility floor.
    var ink = theme === 'custom' ? readable : function (words) { return words; };
    var inkOdd = ink(paint.text, paint.rowOdd), inkEven = ink(paint.text, paint.rowEven), inkTitles = ink(paint.hdrText, paint.bg);
    var changed = inkOdd !== paint.text || inkEven !== paint.text || inkTitles !== paint.hdrText;
    var rows = SAMPLE_FLIGHTS.slice(0, Math.floor(220 / px));
    var titles = ['Airline', 'Flight', noWeather ? null : 'Weather', 'Destination', 'Time', 'Status'];
    // The boards read the logo colours out of the logo; this drawing does
    // not. A pick not saved yet is shown on the board for one load
    // (?rowpal=on or off, fids-core.js _fidsRowPalUrl).
    var logoRows = now('rowPalette') === 'airport';
    var rowsTry = 'rowPalette' in state.drafts ? '&rowpal=' + (logoRows ? 'on' : 'off') : '';
    // v24242 — and languages picked, not saved yet: named in the address,
    // which every board reads first (?langs=)
    var langsTry = 'langs' in state.drafts ? '&langs=' + (now('langs').length ? now('langs') : usualLangs(state.airport)).join(',') : '';
    return el('section', { class: 'card sample', 'aria-label': 'Sample of a departures board' },
      el('div', { class: 'between' }, el('h2', {}, 'Sample'), el('span', { class: 'tag' }, lookDrafts() ? 'With your picks, not saved yet' : 'As it is now')),
      el('div', {
        class: 'board size-' + size + (logoOnly ? ' logos' : '') + (noWeather ? ' no-weather' : ''),
        colours: { '--bg': paint.bg, '--odd': paint.rowOdd, '--even': paint.rowEven, '--ink-odd': inkOdd, '--ink-even': inkEven, '--ink-titles': inkTitles, '--board-font': f ? f.family + ', sans-serif' : 'sans-serif' }
      },
        el('div', { class: 'band' }, el('b', {}, 'Departures'), el('span', { class: 'band-mid' }, state.airport), el('b', {}, '13:52')),
        el('div', { class: 'flight titles' }, titles.map(function (t, i) { return t ? el('span', { class: 'c' + i }, t) : null; })),
        rows.map(function (r) {
          return el('div', { class: 'flight' },
            el('span', { class: 'c0' }, el('i', { class: 'emblem' }, r[1].charAt(0)), logoOnly ? null : el('span', {}, r[0])),
            el('span', { class: 'c1' }, (hideCode ? '' : r[1]) + r[2]),
            noWeather ? null : el('span', { class: 'c2' }, icon('sun'), '4°'),
            el('span', { class: 'c3' }, r[3]), el('span', { class: 'c4' }, r[4]), el('span', { class: 'c5' }, r[5]));
        }),
        el('div', { class: 'floor' })),
      el('p', { class: 'hint' }, 'A drawing with made-up flights, not a live board.'),
      changed ? el('p', { class: 'hint strong' }, 'Some of these words are too close to the colour behind them to be read, so the boards draw them in black or white, as here.') : null,
      f && f.notDrawn ? el('p', { class: 'hint strong' }, 'Possibility cannot be drawn on this page. The boards have it.') : null,
      f ? null : el('p', { class: 'hint strong' }, 'The font stored now is not one this page can draw.'),
      logoRows ? el('p', { class: 'hint strong' }, 'The rows in the airport logo\'s colours are not drawn here. The link below shows them on a board.') : null,
      // v24242 — the drawing is in English whatever the languages; a pick
      // not saved yet is shown on a board through the link (?langs=)
      'langs' in state.drafts ? el('p', { id: 'sample-langs', class: 'hint strong' }, 'The languages you picked are not drawn here. The link below shows them on a board.') : null,
      // the link shows at every width (settings.css keeps .board-link)
      el('p', { class: 'hint board-link' }, el('a', { id: 'open-board', href: BOARDS + 'fids?ap=' + state.airport + rowsTry + langsTry, target: '_blank', rel: 'noopener noreferrer' }, 'Open the departures board in a new tab')));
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
    return [el('h1', {}, 'Design'),
      el('p', { class: 'lede' }, 'Make your own screen: what it says, its pictures and its colours.'),
      el('div', { class: 'cards single' },
        card('Display Studio', null, [
          el('p', {}, 'Make a flight list, a gate screen, a baggage belt screen or a check-in screen for ' + place(code) + ', and put it on a TV. Your designs are kept there.'),
          el('p', {}, 'To change which TV shows a design, or to go back to the normal board, open Screens here and press Choices beside the TV.'),
          el('p', { class: 'hint' }, el('a', { id: 'open-studio', href: studioAddress(code), target: '_blank', rel: 'noopener noreferrer' }, 'Open the Display Studio in a new tab'))
        ], 'card-open-studio'))];
  }

  // ── AIRPORT ───────────────────────────────────────────────────────────────
  function airportView() {
    var code = state.airport, box = state.config[code];
    var top = heading('Airport: ' + place(code), 'Its name and logo on the boards, and whether it is in dry dock.', canChange(code), managerOf(code));
    return [top, el('div', { class: 'cards single' },
      ready(box) ? [nameCard(), logoCard()] : waiting(box, 'the settings of ' + place(code), loadConfig),
      dockCard())];
  }
  function nameCard() {
    var code = state.airport, kept = tidy(stored().displayName), hasLogo = !!logoUrl(), field;
    var press = function () {
      var name = tidy(field.value).slice(0, 60);
      if (name === kept) { say('name', '', ''); return; }
      save(airportChange('name', code, { displayName: name }, TABLE_BOARDS + ' at ' + place(code), {
        words: hasLogo ? 'Saved for ' + place(code) + '. The boards show the logo instead of the name for as long as there is a logo.' : '',
        after: function () { state.nameDraft = null; }
      }));
    };
    field = el('input', {
      type: 'text', id: 'name', class: 'field', maxlength: '60', placeholder: 'The usual name', disabled: !canChange(code), 'aria-label': 'Airport name',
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
      canChange(code) && nameTyped() ? el('p', { class: 'not-yet', id: 'name-not-yet' }, 'Not saved yet') : null,
      el('p', { class: 'hint' }, hasLogo ? 'Not on the boards now: they show the logo below instead of the name.' : 'Under the airport code at the top of the board. Leave it empty for the usual name.'),
      line('name')
    ]);
  }
  function logoUrl() { var l = plainObject(stored().logo); return typeof l.url === 'string' ? l.url : ''; }
  function logoCard() {
    var code = state.airport, url = logoUrl(), shown = pictureUrl(url), admin = canChange(code);
    return card('Airport logo', 'departures and arrivals', [
      el('p', { class: 'hint' }, 'At the top of the board, on white. The colours of the band come from it.'),
      el('div', { class: 'logo-now' }, shown ? picture(shown, 'The logo of ' + place(code)) : el('span', { class: 'quiet' }, url ? 'There is a logo, kept somewhere this page cannot show.' : 'No logo. The boards show the airport code and its name.')),
      admin ? el('div', { class: 'actions left' },
        button('Pick from the library', { id: 'logo-pick', on: { click: function () { pickLogo(code); } } }),
        uploadButton('logo-file', 'Upload a logo', fileTypes('logo'), function (file) { uploadLogo(code, file); }),
        url ? button('Remove the logo', { id: 'logo-remove', on: { click: function () { removeLogo(code); } } }, 'quiet-danger') : null) : null,
      admin ? el('p', { class: 'hint', id: 'logo-file-words' }, fileWords('logo')) : null,
      line('logo'),
      url ? [
        el('h3', {}, 'Logo size'),
        choice({ id: 'logo-size', label: 'Logo size', options: LOGO_SIZES, value: logoSize(), disabled: !admin, pick: function (v) { pickLogoSize(code, v); } }),
        el('p', { class: 'hint' }, 'Large fills the band. Medium and Small leave more white around the logo.'),
        line('logo-size')
      ] : null
    ]);
  }
  function logoSize() { return pick(LOGO_SIZES, plainObject(stored().logo).size || ''); }
  /** The logo kept as it is (its picture, place and the rest), at this size. */
  function pickLogoSize(code, size) {
    if (size === logoSize()) return Promise.resolve(true);
    // the baggage and air traffic bands follow the size too (display-overrides.css)
    var change = airportChange('logo-size', code, {}, 'the departures, arrivals, baggage, check-in and air traffic boards at ' + place(code));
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
  function uploadButton(id, label, types, take) {
    var file = el('input', { type: 'file', id: id, class: 'unseen', accept: types.join(','), on: { change: function () { var f = file.files && file.files[0]; file.value = ''; if (f) take(f); } } });
    return el('span', { class: 'upload' }, file, el('label', { class: 'btn', for: id }, label));
  }
  function uploadLogo(code, file) {
    var problem = fileProblem(file, 'logo');
    if (problem) { say('logo', 'bad', 'Not saved: ' + problem.charAt(0).toLowerCase() + problem.slice(1)); return; }
    var before = logoUrl();
    save({
      line: 'logo', record: 'airport:' + code, airport: code, where: TABLE_BOARDS + ' at ' + place(code), busy: 'Uploading... Keep this page open.',
      send: function () { return { method: 'POST', path: '/api/airport-config/' + code + '/logo', raw: file, type: file.type }; },
      kept: function (a) { var l = plainObject(plainObject(a.config).logo); return !!l.url && l.url !== before; },
      // v24247 — the file goes into the library too, with the airport logos
      done: function (a) { takeConfig(code, a.config); if (plainObject(a.library).items) takeLibrary(a); },
      told: function (a) { return plainObject(a.item).id ? ['ok', savedLine(TABLE_BOARDS + ' at ' + place(code)) + ' It is in the library too, with the airport logos.'] : null; }
    });
  }
  function removeLogo(code) {
    question({
      title: 'Remove the logo of ' + airportName(code) + '?', body: ['The boards go back to the airport code and its name.', 'The band at the top goes back to the airport\'s usual layout.'], yes: 'Remove the logo',
      run: function () { save(airportChange('logo', code, { logo: null }, TABLE_BOARDS + ' at ' + place(code), { words: 'Removed from ' + TABLE_BOARDS + ' at ' + place(code) + '. ' + SOON })); }
    });
  }
  /** The logo kept as it is (its place and size in the band), with this picture. */
  function pickedLogo(code, item) {
    var change = airportChange('logo', code, {}, TABLE_BOARDS + ' at ' + place(code));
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
      title: 'Pick the logo of ' + airportName(code), wide: true, focus: 'logo-words',
      draw: function () {
        if (!ready(state.library)) return waiting(state.library, 'the library', function () { loadMedia(true); });
        var items = state.library.data.filter(function (i) { return i.type === 'image' && i.category === 'airport-logo' && pictureUrl(i.url) && fold(i.label).indexOf(fold(words)) !== -1; });
        return [
          searchField({ id: 'logo-words', placeholder: 'Find by name', 'aria-label': 'Find a logo by name', value: words }, function (t) { words = t; shown = 24; panel.draw(); }),
          items.length ? el('ul', { class: 'grid' }, items.slice(0, shown).map(function (i, n) {
            return el('li', {}, el('button', { type: 'button', class: 'tile-button', id: 'logo-' + n, on: { click: function () {
              closeAll();
              pickedLogo(code, i);
            } } }, el('span', { class: 'thumb' }, picture(i.url)), el('span', { class: 'thumb-name' }, tidy(i.label) || 'No name')));
          })) : el('p', { class: 'quiet' }, 'No airport logo by that name in the library.'),
          items.length > shown ? el('div', { class: 'actions left' }, button('Show more (' + (items.length - shown) + ')', { id: 'more-logos', on: { click: function () { shown += 24; panel.draw(); } } })) : null
        ];
      }
    });
  }

  /** The four ways an airport can be in trouble, as the server tells them. */
  function dockLists(d) {
    d = plainObject(d);
    var info = plainObject(d.autoInfo), codes = function (v) { return (Array.isArray(v) ? v : Object.keys(plainObject(v))).map(function (c) { return String(c).toUpperCase(); }).filter(function (c) { return /^[A-Z0-9]{3,4}$/.test(c); }); };
    var since = function (v) { var w = when(v); return w ? ' since ' + w : ''; };
    return {
      staff: codes(d.docked).map(function (c) { return { code: c, words: 'Put here by staff.' }; }),
      itself: codes(d.auto).map(function (c) {
        var i = plainObject(info[c]);
        return { code: c, words: 'Its own flight list is ' + (i.state === 'error' ? 'down' : 'refusing us') + since(i.since) + '. It comes back by itself when the list answers again.' };
      }),
      trouble: codes(d.watch).map(function (c) {
        var i = plainObject(plainObject(d.watch)[c]);
        return { code: c, words: 'Its flight list is ' + (i.state === 'blocked' ? 'refusing us' : 'failing') + since(i.since) + (i.noAuto ? '. It stays on the boards: ' + tidy(i.noAuto) + '.' : '. If that goes on, it goes into dry dock by itself.') };
      }),
      today: codes(d.partial).map(function (c) {
        var i = plainObject(plainObject(d.partial)[c]), side = Object.keys(plainObject(i.dirs)).filter(function (k) { return k === 'dep' || k === 'arr'; });
        return { code: c, words: 'Today\'s flights are fine. Tomorrow\'s ' + (side.length === 1 ? (side[0] === 'dep' ? 'departures ' : 'arrivals ') : '') + 'are missing' + since(i.since) + '.' };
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
      return list.length ? [el('h3', {}, title), el('ul', { class: 'rows' }, list.map(function (x) {
        return el('li', {}, el('span', { class: 'row-words' }, el('b', {}, place(x.code)), el('span', {}, x.words)), act && isAdmin() ? act(x.code) : null);
      }))] : null;
    };
    return card('Dry dock', '', [
      el('p', { class: 'hint' }, 'An airport in dry dock is left out of the airport lists and the tours. Its TVs in the Screens list show other airports until it is back. Its boards still open from their own address.'),
      el('p', { class: 'big-line' }, mine ? place(code) + ' is in dry dock.' : byItself ? place(code) + ' is off the air by itself: its flight list does not answer.' : place(code) + ' is in service.'),
      // a Manager of this airport changes its name and logo above, not this
      !isAdmin() && canChange(code) ? el('p', { class: 'hint' }, 'Only an Admin can put an airport in dry dock or take it out.') : null,
      isAdmin() ? el('div', { class: 'actions left' }, mine
        ? button('Take ' + airportName(code) + ' out of dry dock', { id: 'undock', on: { click: function () { dock(code, false); } } }, 'primary')
        : button('Put ' + airportName(code) + ' in dry dock', { id: 'dock', on: { click: function () {
          question({
            title: 'Put ' + airportName(code) + ' in dry dock?', yes: 'Put it in dry dock',
            body: ['It leaves the airport lists and the tours. The TVs in the Screens list at ' + place(code) + ' show other airports instead.', 'You can take it out again here.'],
            run: function () { dock(code, true); }
          });
        } } }, 'quiet-danger')) : null,
      line('dock'),
      group('In dry dock', lists.staff, function (c) { return c === code ? null : button('Take out', { id: 'undock-' + c, 'aria-label': 'Take ' + place(c) + ' out of dry dock', on: { click: function () { dock(c, false); } } }); }),
      group('Off the air by itself', lists.itself),
      group('Flight list in trouble, still on the boards', lists.trouble),
      group('Today only', lists.today),
      lists.staff.length + lists.itself.length + lists.trouble.length + lists.today.length ? null : el('p', { class: 'quiet' }, 'Every airport is in service.')
    ]);
  }
  function dock(code, into) {
    save({
      line: 'dock', record: 'dry-dock',
      words: place(code) + (into ? ' is in dry dock. ' : ' is out of dry dock. ') + SOON,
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
    if (!screensAllowed()) return [top, el('div', { class: 'card' }, el('p', { class: 'quiet' }, 'Only an Admin, or a Manager of an airport, can see the list of screens.'))];
    if (!ready(state.screens)) return [top, waiting(state.screens, 'the list of screens', loadScreens)];
    // A Manager is sent the screens of their own airports only (the server).
    var all = Object.keys(state.screens.data).filter(function (c) { return SCREEN_CODE.test(c); }).map(function (c) {
      var s = plainObject(state.screens.data[c]);
      return { code: c, name: tidy(s.name) || 'No name', airport: String(s.airport || ''), board: String(s.board || ''), gate: String(s.gate || ''), at: s.updatedAt,
        belt: String(s.belt || ''), choices: screenChoices(s.choices, String(s.board || '')), design: String(s.design || ''), stored: s };
    }).sort(function (a, b) { return a.airport.localeCompare(b.airport) || a.name.localeCompare(b.name, 'en', { numeric: true }); });
    var here = all.filter(function (s) { return s.airport === state.airport; }), away = all.filter(function (s) { return s.airport !== state.airport; });
    var addOne = canHere() ? button('Add a screen', { id: 'add-screen', on: { click: function () { screenPanel(null); } } }, 'primary') : null;
    return [top, el('div', { class: 'cards single' },
      line('screens'),
      el('section', { class: 'card', 'aria-label': 'Screens at this airport' },
        el('div', { class: 'between' }, el('h2', {}, 'At ' + place(state.airport)), addOne),
        !canHere() ? el('p', { class: 'quiet' }, 'You are not a Manager of ' + place(state.airport) + ', so its screens are not yours to see or change. Yours are below.') :
        here.length ? screenRows(here) : el('div', { class: 'empty' },
          el('p', {}, el('b', {}, all.length ? 'No screens at ' + place(state.airport) + ' yet.' : 'No screens yet.')),
          el('ol', {},
            el('li', {}, 'On the TV, open ', el('b', {}, 'fids.orionconnected.com/screen'), '.'),
            el('li', {}, 'The TV shows a code of six letters and numbers.'),
            el('li', {}, 'Here, press Add a screen and type the code.')))),
      away.length ? el('section', { class: 'card', 'aria-label': 'Screens at other airports' }, el('h2', {}, isAdmin() ? 'At other airports' : 'At your other airports'), screenRows(away)) : null)];
  }
  function showsWords(s) {
    var board = labelOf(SCREEN_BOARDS, s.board) || 'A board this page does not know';
    if (s.board === 'bids' && s.belt) return 'Baggage, belt ' + s.belt;
    return s.board === 'gids' ? (s.gate ? 'Gate ' + s.gate : 'A gate the TV picks by itself') : board;
  }
  function screenRows(list) {
    return el('ul', { class: 'rows screens' }, list.map(function (s) {
      var open = !!state.screenOpen[s.code], own = choicesWords(s.choices, s.board);
      // a TV that plays a design: its name, from the designs of its airport
      if (s.design && !state.designs[s.airport]) loadDesigns(s.airport);
      return el('li', {}, el('span', { class: 'tile' }, icon('screens')),
        el('span', { class: 'row-words' }, el('b', {}, s.name),
          el('span', {}, showsWords(s) + (s.airport === state.airport ? '' : ', ' + place(s.airport)) + '. Code ' + s.code + '.'),
          own ? el('span', { id: 'own-' + s.code }, own) : null,
          s.design ? el('span', { id: 'design-' + s.code }, 'Plays the Studio design ' + designName(s.airport, s.design) + ' instead of the normal board.') : null,
          isDocked(s.airport) ? el('span', { class: 'warn-words' }, place(s.airport) + ' is in dry dock, so this TV shows other airports.') : null),
        el('span', { class: 'actions' },
          button('Choices', { id: 'choices-' + s.code, 'aria-expanded': open ? 'true' : 'false', 'aria-controls': 'choices-area-' + s.code, 'aria-label': 'Choices of ' + s.name,
            on: { click: function () { if (open) { delete state.screenOpen[s.code]; delete state.screenDrafts[s.code]; } else state.screenOpen[s.code] = true; draw(); } } }),
          canChange(s.airport) ? button('Change', { id: 'change-' + s.code, 'aria-label': 'Change ' + s.name, on: { click: function () { screenPanel(s); } } }) : null,
          canChange(s.airport) ? button('Remove', { id: 'remove-' + s.code, 'aria-label': 'Remove ' + s.name, on: { click: function () { removeScreen(s); } } }, 'quiet-danger') : null),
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
    var said = [];
    if (c.langs.length) said.push('In ' + c.langs.map(function (l) { return labelOf(SCREEN_LANGS, l); }).join(' and ') + (c.langs.length === 1 ? ' only' : ''));
    if (board === 'fids' && c.view) said.push(labelOf(SCREEN_VIEWS, c.view));
    if (c.turned) said.push(labelOf(SCREEN_TURNS, c.turned));
    if (board === 'gids') {
      var off = SCREEN_BLOCKS.filter(function (b) { return !c.blocks[b.value]; }).map(function (b) { return b.label.toLowerCase(); });
      if (off.length) said.push('Without the ' + off.join(' or the '));
      var shown = c.order.filter(function (k) { return c.blocks[k]; });
      if (c.ordered && shown.length > 1) said.push('From the left: ' + shown.map(function (k) { return labelOf(SCREEN_BLOCKS, k).toLowerCase(); }).join(', then '));
      if (c.bg === 'custom') said.push('Background: ' + count(c.pics.length, 'picture', 'pictures') + ' from the library');
      else if (c.bg) said.push('Background: ' + labelOf(SCREEN_BGS, c.bg).toLowerCase());
    }
    return said.length ? 'Own choices: ' + said.join('. ') + '.' : '';
  }
  /** What is wrong with a TV's choices, or ''. */
  function choicesProblem(c, belt, board) {
    if (c.langs.length > 1 && c.langs[0] === c.langs[1]) return 'Pick two different languages, or one.';
    if (board === 'gids' && !SCREEN_BLOCKS.some(function (b) { return c.blocks[b.value]; })) return 'Keep at least one block on: a gate screen needs something to show.';
    if (board === 'gids' && c.bg === 'custom' && !c.pics.length) return 'Add at least one picture from the library, or pick another background.';
    if (board === 'gids' && c.bg === 'custom' && c.pics.length > SCREEN_BG_PICS_MAX) return 'A background takes at most ' + SCREEN_BG_PICS_MAX + ' pictures.';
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
    return el('div', { class: 'ask' }, el('span', { class: 'over' }, 'Gate screen blocks'),
      el('p', { class: 'hint' }, 'From the left of the screen: the first one here is on the left. Up and Down move a block.'),
      c.ordered ? null : el('p', { class: 'hint', id: 'block-order-tv-' + code }, 'No order of its own yet: the TV shows the order kept on it, which is this one unless staff moved a block in the menu on that TV. Moving a block here gives this TV its own order.'),
      el('ul', { class: 'rows order' }, c.order.map(function (k, n) {
        var b = { value: k, label: labelOf(SCREEN_BLOCKS, k) }, id = 'block-' + k + '-' + code;
        return el('li', {},
          el('span', { class: 'ticks one' }, el('label', { for: id }, el('input', { type: 'checkbox', id: id, checked: !!c.blocks[k], disabled: !may,
            on: { change: function (e) { c.blocks[k] = !!e.target.checked; keep(); } } }), el('span', {}, el('b', {}, b.label)))),
          may ? el('span', { class: 'actions' },
            n > 0 ? button('Up', { id: 'block-up-' + k + '-' + code, 'aria-label': 'Move ' + b.label.toLowerCase() + ' up, to the left', on: { click: function () { move(k, -1); } } }) : null,
            n < c.order.length - 1 ? button('Down', { id: 'block-down-' + k + '-' + code, 'aria-label': 'Move ' + b.label.toLowerCase() + ' down, to the right', on: { click: function () { move(k, 1); } } }) : null) : null);
      })));
  }
  /** The background of a gate TV, and the pictures of a custom one. */
  function backgroundChoice(s, c, may, keep) {
    var code = s.code;
    var kids = [el('span', { class: 'over' }, 'Background'),
      choice({ id: 'bg-' + code, label: 'Background of ' + s.name, options: SCREEN_BGS, value: c.bg, disabled: !may, pick: function (v) { c.bg = v; keep(); } }),
      el('p', { class: 'hint' }, (c.bg ? 'For this TV, over what was picked in the menu on it.' : 'The city photo, or what staff picked in the menu on this TV.') +
        ' It shows where a gate shows a picture: when no flight is at the gate, at a gate for arrivals only, and on the welcome panel.')];
    if (c.bg === 'custom') {
      var lib = state.library;
      if (!ready(lib) && !(lib && (lib.loading || lib.failed))) loadMedia();
      var move = function (n, step) { var to = n + step; if (to < 0 || to >= c.pics.length) return; var id = c.pics.splice(n, 1)[0]; c.pics.splice(to, 0, id); keep(); };
      kids.push(ready(lib) ? null : lib && lib.failed
          ? el('p', { class: 'line bad', id: 'bgpic-library-' + code }, el('span', { class: 'mark' }, icon('warn')), el('span', {}, 'The library could not be read, so the pictures cannot be shown. '),
              button('Try again', { id: 'bgpic-again-' + code, on: { click: function () { loadMedia(true); draw(); } } }))
          : el('p', { class: 'quiet', id: 'bgpic-library-' + code }, 'Reading the library...'),
        c.pics.length ? el('ul', { class: 'rows pics' }, c.pics.map(function (id, n) {
          var i = itemById(id), name = i ? itemName(i) : 'the picture';
          return el('li', {}, i ? thumb(i) : null,
            el('span', { class: 'row-words' }, el('b', {}, i ? itemName(i) : (ready(state.library) ? 'Not in the library any more' : 'A picture of the library')),
              el('span', {}, i ? 'Picture ' + (n + 1) + ' of ' + c.pics.length + '.' : (ready(state.library) ? 'It is left out when the choices are saved.' : 'Reading the library...'))),
            may ? el('span', { class: 'actions' },
              n > 0 ? button('Up', { id: 'bgpic-up-' + n + '-' + code, 'aria-label': 'Move ' + name + ' up', on: { click: function () { move(n, -1); } } }) : null,
              n < c.pics.length - 1 ? button('Down', { id: 'bgpic-down-' + n + '-' + code, 'aria-label': 'Move ' + name + ' down', on: { click: function () { move(n, 1); } } }) : null,
              button('Take off', { id: 'bgpic-off-' + n + '-' + code, 'aria-label': 'Take ' + name + ' off the background', on: { click: function () { c.pics.splice(n, 1); keep(); } } }, 'quiet-danger')) : null);
        })) : el('p', { class: 'quiet' }, 'No pictures yet.'),
        el('p', { class: 'hint' }, 'They take turns behind the gate, in this order. Up to ' + SCREEN_BG_PICS_MAX + '.'),
        may && c.pics.length < SCREEN_BG_PICS_MAX ? el('div', { class: 'actions left' }, button('Add a picture', { id: 'bgpic-add-' + code, on: { click: function () { pickBackground(s, c, keep); } } })) : null);
    }
    return el('div', { class: 'ask' }, kids);
  }
  /** Pick a picture of the library for the background of a gate TV. */
  function pickBackground(s, c, keep) {
    var words = '', shown = 24;
    var panel = openPanel({
      title: 'Add a picture behind ' + s.name, wide: true, focus: 'bgpick-words',
      draw: function () {
        if (!ready(state.library)) return waiting(state.library, 'the library', function () { loadMedia(true); });
        var items = state.library.data.filter(function (i) { return i.type === 'image' && pictureUrl(i.url) && c.pics.indexOf(i.id) === -1 && fold(i.label).indexOf(fold(words)) !== -1; });
        // the pictures kept as backgrounds first, then the rest (ads and logos
        // carry words or a mark, so they come last), each in library order
        items = items.filter(function (i) { return i.category === 'background'; }).concat(items.filter(function (i) { return i.category !== 'background'; }));
        return [
          searchField({ id: 'bgpick-words', placeholder: 'Find by name', 'aria-label': 'Find a picture by name', value: words }, function (t) { words = t; shown = 24; panel.draw(); }),
          items.length ? el('ul', { class: 'grid' }, items.slice(0, shown).map(function (i, n) {
            return el('li', {}, el('button', { type: 'button', class: 'tile-button', id: 'bgpick-' + n, on: { click: function () {
              closeAll();
              if (c.pics.indexOf(i.id) === -1 && c.pics.length < SCREEN_BG_PICS_MAX) c.pics.push(i.id);
              keep();
            } } }, el('span', { class: 'thumb' }, picture(i.url)), el('span', { class: 'thumb-name' }, itemName(i)),
              el('span', { class: 'thumb-words' }, labelOf(MEDIA_KINDS, i.category || 'ads') || 'Picture')));
          })) : el('p', { class: 'quiet' }, words ? 'No picture by that name in the library.' : 'No other picture in the library. Pictures are added on the Library page.'),
          items.length > shown ? el('div', { class: 'actions left' }, button('Show more (' + (items.length - shown) + ')', { id: 'more-bgpicks', on: { click: function () { shown += 24; panel.draw(); } } })) : null
        ];
      }
    });
  }
  // ── A STUDIO DESIGN ON A TV (v24237) ──────────────────────────────────────
  // A TV can play a design made and published in the Display Studio
  // instead of its normal board: one of the published designs of its airport
  // made for its kind of screen. Cleared, it goes back to its normal board.
  /** The name of a design of an airport, as the list of designs has it. */
  function designName(code, id) {
    var list = ready(state.designs[code]) ? state.designs[code].data : {};
    var d = plainObject(list[id]);
    return d.name ? '"' + d.name + '"' : '(' + id + ')';
  }
  /** v24278 — the line a TV had before a design of another kind took it (the
   *  server keeps it as `before`): its normal board, or null. */
  function lineBefore(s) {
    var b = plainObject(plainObject(s.stored).before);
    return labelOf(SCREEN_BOARDS, b.board) ? { board: b.board, gate: String(b.gate || ''), belt: String(b.belt || ''), choices: b.choices || null } : null;
  }
  /** The Design choice of a TV: Normal board, or a published design that fits. */
  function designChoice(s, draft, may, keep) {
    if (!labelOf(SCREEN_BOARDS, s.board)) return null;
    var id = 'design-of-' + s.code, box = state.designs[s.airport];
    if (!box) loadDesigns(s.airport);
    if (!ready(box)) {
      return el('div', { class: 'ask' }, el('span', { class: 'over' }, 'Design'),
        box && box.failed ? el('p', { class: 'hint' }, 'The Studio designs of ' + place(s.airport) + ' could not be read. This TV keeps the design it has.') :
          el('p', { class: 'quiet' }, 'Reading the Studio designs...'));
    }
    var list = plainObject(box.data);
    // v24278 — a check-in TV has no board of its own without a design
    var before = s.design ? lineBefore(s) : null, desk = s.board === 'checkin' && !before;
    var usual = desk ? 'No design (the departures board)' : before ? 'Normal board (' + showsWords(before) + ')' : 'Normal board';
    var options = [{ value: '', label: usual }];
    Object.keys(list).forEach(function (k) {
      var d = plainObject(list[k]), live = plainObject(d.published);
      if (d.family === s.board && live.version) options.push({ value: k, label: String(d.name || k) + ' (version ' + live.version + ')' });
    });
    if (draft.design && !options.some(function (o) { return o.value === draft.design; })) options.push({ value: draft.design, label: 'A design that is not published any more' });
    var pick = el('select', { id: id, class: 'field', disabled: !may, 'aria-label': 'Design of ' + s.name, on: { change: function (e) { draft.design = e.target.value; keep(); } } },
      options.map(function (o) { return el('option', { value: o.value }, o.label); }));
    pick.value = draft.design || '';
    return el('div', { class: 'ask' }, el('label', { for: id }, 'Design'), pick,
      el('p', { class: 'hint' }, options.length > 1
        ? (desk ? 'Pick the check-in design this TV shows. With none, or one it cannot play, it shows the departures of ' + place(s.airport) + '.'
          : before ? 'Normal board puts back what this TV showed before the design.'
          : 'Normal board is the usual board. A design is made and published in the Display Studio; a TV that cannot play it shows its normal board.')
        : desk ? 'No check-in design is published at ' + place(s.airport) + ' yet, so this TV shows the departures. Make one in the Display Studio (Design, in the list of sections).'
        : 'No design for this kind of screen is published at ' + place(s.airport) + ' yet. Designs are made and published in the Display Studio.'));
  }
  function choicesArea(s) {
    var may = canChange(s.airport), code = s.code;
    var draft = state.screenDrafts[code] || { choices: JSON.parse(JSON.stringify(s.choices)), belt: s.belt, design: s.design };
    var c = draft.choices;
    var changed = !sameThing(choicesBody(c, s.board), choicesBody(s.choices, s.board)) || (s.board === 'bids' && tidy(draft.belt).toUpperCase() !== s.belt)
      || (draft.design || '') !== s.design;
    var keep = function () { state.screenDrafts[code] = draft; draw(); };
    var langList = function (id, label, value, options, pick, off) {
      var box = el('select', { id: id, class: 'field', disabled: !may || !!off, 'aria-label': label + ' of ' + s.name, on: { change: function (e) { pick(e.target.value); } } },
        options.map(function (o) { return el('option', { value: o.value }, o.label); }));
      box.value = value;
      return el('div', { class: 'ask' }, el('label', { for: id }, label), box);
    };
    var main = c.langs[0] || '', second = c.langs[1] || '';
    var kids = [
      el('h3', {}, 'Choices of ' + s.name),
      may ? el('p', { class: 'hint' }, 'For this TV only. It takes them within 2 minutes.') :
        el('p', { class: 'notice' }, 'You can look here, but not change them: only ' + managerOf(s.airport) + ' can.'),
      el('div', { class: 'pair' },
        langList('langs-main-' + code, 'Main language', main, [{ value: '', label: 'As the airport' }].concat(SCREEN_LANGS), function (v) {
          c.langs = v ? [v].concat(second && second !== v ? [second] : []) : []; keep();
        }),
        langList('langs-second-' + code, 'Second language', second, [{ value: '', label: 'None' }].concat(SCREEN_LANGS.filter(function (l) { return l.value !== main; })), function (v) {
          if (!main) return;
          c.langs = v ? [main, v] : [main]; keep();
        }, !main)),
      main ? null : el('p', { class: 'hint' }, 'With no main language picked, the TV speaks the languages of the airport.'),
      designChoice(s, draft, may, keep),
      s.board === 'fids' ? el('div', { class: 'ask' }, el('span', { class: 'over' }, 'What it shows'),
        choice({ id: 'view-' + code, label: 'What ' + s.name + ' shows', options: SCREEN_VIEWS, value: c.view, disabled: !may, pick: function (v) { c.view = v; keep(); } })) : null,
      el('div', { class: 'ask' }, el('span', { class: 'over' }, 'How the TV stands'),
        choice({ id: 'turned-' + code, label: 'How ' + s.name + ' stands', options: SCREEN_TURNS, value: c.turned, disabled: !may, pick: function (v) { c.turned = v; keep(); } }),
        el('p', { class: 'hint' }, 'For a TV hung on its side. Upright when the TV turns its own picture; if it does not, the turn that shows the board the right way up (right is the way a clock turns).')),
      s.board === 'gids' ? blocksChoice(s, c, may, keep) : null,
      s.board === 'gids' ? backgroundChoice(s, c, may, keep) : null,
      s.board === 'bids' ? el('div', { class: 'ask' }, el('label', { for: 'belt-' + code }, 'Belt'),
        el('input', { type: 'text', id: 'belt-' + code, class: 'field short', value: draft.belt, maxlength: '7', autocomplete: 'off', spellcheck: 'false', disabled: !may,
          on: { input: function (e) { draft.belt = e.target.value; state.screenDrafts[code] = draft; if (changed !== (tidy(draft.belt).toUpperCase() !== s.belt)) draw(); } } }),
        el('p', { class: 'hint' }, 'Like 2, 4A or 1-4. Left empty, the TV keeps a belt its address names, or picks one by itself.')) : null,
      line('choices-' + code),
      may && changed ? el('div', { class: 'actions' },
        button('Undo', { id: 'undo-choices-' + code, on: { click: function () { delete state.screenDrafts[code]; say('choices-' + code, '', ''); draw(); } } }),
        button('Save choices', { id: 'save-choices-' + code, on: { click: function () { saveChoices(s, draft); } } }, 'primary')) : null
    ];
    return el('div', { class: 'choices', id: 'choices-area-' + code, role: 'group', 'aria-label': 'Choices of ' + s.name }, kids);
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
    if (problem) { say('choices-' + s.code, 'bad', problem); return; }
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
      line: 'choices-' + s.code, record: 'screens', airport: s.airport, where: 'screen ' + s.name + ' (' + s.code + ')', when: 'The TV changes within 2 minutes.',
      why: function (a) { return a.status === 403 && !isAdmin() && canChange(s.airport) ? 'Not saved: that TV is a screen of another airport now, so it is not yours to change. An Admin can.' : ''; },
      send: function () { return { method: 'PUT', path: '/api/screens/' + s.code, body: body }; },
      kept: function (a) { var k = plainObject(a.screen); return k.board === body.board && String(k.belt || '') === belt && sameThing(k.choices || null, choices) && String(k.design || '') === design; },
      done: function (a) { state.screens.data[s.code] = a.screen; state.screens = fresher(state.screens.data); delete state.screenDrafts[s.code]; }
    });
  }
  /** What is wrong with a screen's form, or ''. */
  function screenProblem(f, taken) {
    if (!SCREEN_CODE.test(f.code)) return 'The code is the six letters and numbers on the TV. It never has I, O, 0 or 1.';
    if (taken) return 'That TV is in the list already, as "' + taken + '". Use Change beside it.';
    if (!f.name) return 'Give the screen a name, like Gate 4 or Arrivals hall.';
    if (!airportName(f.airport)) return 'Pick an airport.';
    if (!canChange(f.airport)) return 'You are not a Manager of ' + place(f.airport) + '. Pick one of your airports.';
    if (!labelOf(SCREEN_BOARDS, f.board)) return 'Pick what it shows.';
    if (f.board === 'gids' && f.gate && !GATE.test(f.gate)) return 'A gate looks like 4, A4, C77 or 12B.';
    return '';
  }
  function screenPanel(s) {
    var f = { code: s ? s.code : '', name: s ? s.name : '', airport: s ? s.airport : state.airport, board: s ? s.board : 'fids', gate: s ? s.gate : '' };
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
      if (problem) { say('screen', 'bad', problem); return; }
      var body = { name: send.name, airport: send.airport, board: send.board, gate: send.gate };
      save({
        line: 'screen', record: 'screens', airport: send.airport, what: 'Screen ' + send.name + ' (' + send.code + ')', where: 'screen ' + send.name + ' (' + send.code + ')', when: 'The TV changes within 2 minutes.',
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
      title: s ? 'Change ' + s.name : 'Add a screen', focus: s ? 'screen-name' : 'screen-code',
      typed: function () { return JSON.stringify(f) !== first; },
      draw: function () {
        return [
          s ? el('p', { class: 'quiet' }, 'Code ' + s.code) : text('screen-code', 'Code on the TV', 'code', 'Open fids.orionconnected.com/screen on the TV to see it.', { maxlength: '6', class: 'field code-big', autocapitalize: 'characters' }),
          text('screen-name', 'Name', 'name', 'For you, so you know which TV it is.', { maxlength: '48', placeholder: 'Gate 4' }),
          el('div', { class: 'ask' }, el('span', { class: 'over' }, 'What it shows'),
            choice({ id: 'screen-board', label: 'What it shows', options: SCREEN_BOARDS, value: f.board, pick: function (v) { f.board = v; panel.draw(); } })),
          f.board === 'checkin' ? el('p', { class: 'hint' }, 'It shows the departures until you give it a check-in design: press Choices beside it after you save.') : null,
          f.board === 'gids' ? text('screen-gate', 'Gate', 'gate', 'Like 4, A4, C77 or 12B. Left empty, the TV picks a gate by itself.', { maxlength: '5' }) : null,
          el('div', { class: 'ask' }, el('label', { for: 'screen-airport' }, 'Airport'),
            finder({ id: 'screen-airport', label: 'Airport of this screen', hint: 'Type a name or code', shown: place(f.airport), options: AIRPORTS.filter(function (a) { return canChange(a[0]); }), none: 'None of your airports by that name or code.', pick: function (c) { f.airport = c; panel.draw(); } })),
          line('screen'),
          el('div', { class: 'actions' }, button('Cancel', { on: { click: function () { panel.close(); } } }), button('Save', { id: 'save-screen', on: { click: press } }, 'primary'))
        ];
      }
    });
  }
  function removeScreen(s) {
    question({
      title: 'Remove ' + s.name + '?', yes: 'Remove it',
      body: ['The TV with the code ' + s.code + ' stops showing ' + showsWords(s).toLowerCase() + ' and goes back to showing its code.', 'To use it again, add it with that code.'],
      run: function () {
        save({
          line: 'screens', record: 'screens', airport: s.airport, words: 'Removed ' + s.name + ' (' + s.code + '). The TV shows its code within 2 minutes.', busy: 'Removing...',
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
      !isAdmin() && canHere() ? el('p', { class: 'notice' }, 'You can set how often a video plays at ' + place(state.airport) + '. Only an Admin can change the rest of this page.') : null];
    if (!ready(state.library)) return [top, waiting(state.library, 'the library', loadMedia)];
    return [top, el('div', { class: 'cards single' }, videosCard(), adsCard(), libraryCard())];
  }
  // v24277 — the one choice of this section that belongs to the airport at the top
  function videosCard() {
    var box = state.config[state.airport];
    if (!ready(box)) return waiting(box, 'how often a video plays at ' + place(state.airport), loadConfig);
    return simpleCard({
      key: 'videos', title: 'Videos at the gates', ask: 'How often a video plays', field: 'videoEvery', options: VIDEO_EVERY, where: 'the gate screens',
      hint: 'On each gate screen of ' + airportName(state.airport) + '. Pictures and the other pages play in between.'
    });
  }
  function itemById(id) { return (ready(state.library) ? state.library.data : []).filter(function (i) { return i.id === id; })[0] || null; }
  function itemName(i) { return tidy(i.label) || 'No name'; }
  function isPlaylist(i) { return i.source === 'youtube' && i.ytType === 'playlist'; }
  function itemWords(i) {
    if (i.source === 'youtube') return isPlaylist(i) ? 'YouTube playlist' : 'YouTube video';
    return [i.type === 'video' ? 'Video' : 'Picture', fileSize(i.sizeBytes)].filter(Boolean).join(', ');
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
    return timeWords(i) + (cities.length ? '. Only on flights to ' + cities.map(place).join(', ') : '');
  }
  function timeWords(i) {
    var secs = adSeconds(i), time = secs ? secs + ' seconds' : 'the usual ' + AD_SECONDS.usual + ' seconds';
    if (i.type !== 'video') return 'On screen ' + time;
    if (!adLoops(i) && !isPlaylist(i)) return 'Plays once, to its end';
    return (adLoops(i) ? (isPlaylist(i) ? 'Loops the playlist' : 'Loops') : 'Plays the playlist once') + (isPlaylist(i) ? ', the next video each turn' : '')
      + ', on screen ' + (adLoops(i) ? '' : 'up to ') + time + ', then to the end of the video under way';
  }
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
  function logoWords(codes) { return 'It is the logo of ' + codes.map(place).join(', ') + '.'; }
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
    return el('section', { class: 'card', 'aria-label': 'Library' },
      el('div', { class: 'between' }, el('h2', {}, 'Library'), el('span', { class: 'quiet' }, count(state.library.data.length, 'item', 'items'))),
      admin ? el('div', { class: 'actions left' }, button('Add a file', { id: 'add-file', on: { click: filePanel } }, 'primary'), button('Add a YouTube video or playlist', { id: 'add-youtube', on: { click: youtubePanel } })) : null,
      line('library'),
      el('div', { class: 'filters' },
        choice({ id: 'kind', label: 'Kind', options: [{ value: '', label: 'All' }].concat(MEDIA_KINDS), value: f.kind, pick: function (v) { f.kind = v; f.shown = 24; draw(); } }),
        searchField({ id: 'library-words', placeholder: 'Find by name', 'aria-label': 'Find in the library by name', value: f.words }, function (t) { f.words = t; f.shown = 24; draw(); })),
      items.length ? el('ul', { class: 'grid' }, items.slice(0, f.shown).map(function (i) {
        return el('li', {}, el('button', { type: 'button', class: 'tile-button', id: 'item-' + i.id, on: { click: function () { itemPanel(i.id); } } },
          thumb(i), el('span', { class: 'thumb-name' }, itemName(i)), el('span', { class: 'thumb-words' }, itemWords(i))));
      })) : el('p', { class: 'quiet' }, f.words || f.kind ? 'Nothing here by that name and kind.' : 'The library is empty.'),
      items.length > f.shown ? el('div', { class: 'actions left' }, button('Show more (' + (items.length - f.shown) + ')', { id: 'more-items', on: { click: function () { f.shown += 24; draw(); } } })) : null);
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
      if (!label) { say('item', 'bad', 'Give it a name.'); return; }
      save({
        line: 'item', record: 'library', what: 'The new name "' + label + '"', words: 'Saved: it is called "' + label + '" now.',
        send: function () { return { method: 'PATCH', path: '/api/media-library/' + encodeURIComponent(id), body: { label: label } }; },
        kept: function (a) { return plainObject(a.item).label === label; }, done: takeLibrary
      });
    };
    var pressPlay = function () {
      var i = itemById(id), typed = tidy(seconds), secs = null;
      if (!i) return;
      if (typed) {
        secs = /^\d+$/.test(typed) ? Number(typed) : NaN;
        if (!(secs >= AD_SECONDS.least && secs <= AD_SECONDS.most)) { say('playback', 'bad', 'Give a number of seconds from ' + AD_SECONDS.least + ' to ' + AD_SECONDS.most + ', or leave it empty for the usual ' + AD_SECONDS.usual + '.'); return; }
      }
      var video = i.type === 'video', body = { duration: secs };
      if (video) body.loop = loops;
      var told = (secs ? 'On screen ' + secs + ' seconds' : 'On screen the usual ' + AD_SECONDS.usual + ' seconds') + (video ? (loops ? ', looping' : ', played once') : '') + '. ' + GATE_LATER;
      save({
        line: 'playback', record: 'library', what: 'The time on screen of "' + itemName(i) + '"', words: 'Saved. ' + told,
        send: function () { return { method: 'PATCH', path: '/api/media-library/' + encodeURIComponent(id), body: { playback: body } }; },
        kept: function (a) { var p = plainObject(plainObject(a.item).playback); return adSeconds(a.item) === (secs || 0) && (!video || (p.loop !== false) === loops); },
        done: takeLibrary
      });
    };
    var pressFlights = function () {
      var i = itemById(id), sent = only ? cities.slice() : [];
      if (!i) return;
      // never saved as every flight without a word
      if (only && !sent.length) { say('flights', 'bad', 'Not saved: no city is picked. Add one, or choose "Every flight of the airline".'); return; }
      if (sent.length > AD_CITIES_MOST) { say('flights', 'bad', 'Not saved: that is ' + sent.length + ' cities. Pick ' + AD_CITIES_MOST + ' at most.'); return; }
      save({
        line: 'flights', record: 'library', what: 'The flights of "' + itemName(i) + '"',
        words: 'Saved. It plays ' + (sent.length ? 'only on flights to ' + sent.map(place).join(', ') : 'on every flight of its airline') + '. ' + GATE_LATER,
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
        if (!i) return el('p', {}, 'It is not in the library any more.');
        var url = pictureUrl(i.url), used = usedBy(id), admin = isAdmin(), logos = logoOf(i);
        return [
          el('div', { class: 'viewer' }, url ? (i.type === 'video' ? el('video', { src: url, controls: true, preload: 'metadata', playsinline: true }) : picture(url, itemName(i))) : el('p', { class: 'quiet' }, i.source === 'youtube' ? itemWords(i) + ', plays from YouTube' : 'This page cannot show it.')),
          el('div', { class: 'ask' }, el('label', { for: 'item-name' }, 'Name'), el('div', { class: 'together' },
            el('input', { type: 'text', id: 'item-name', class: 'field', maxlength: '80', value: name, disabled: !admin, on: { input: function (e) { name = e.target.value; }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); press(); } } } }),
            admin ? button('Save', { id: 'save-item', on: { click: press } }, 'primary') : null)),
          line('item'),
          (i.category || 'ads') === 'ads' ? [playControls(i, admin), flightControls(admin)] : null,
          el('p', { class: 'quiet' }, itemWords(i) + '. ' + (labelOf(MEDIA_KINDS, i.category || 'ads') || 'Gate screen ads') + '. Added ' + (when(Number(i.uploadedAt)) || 'some time ago') + '.'),
          el('p', { class: 'quiet' }, used.length ? 'Plays on the gate screens of ' + used.map(airlineName).join(', ') + '.' : 'No airline plays it.'),
          logos.length ? el('p', { class: 'quiet', id: 'item-logo-of' }, logoWords(logos)) : null,
          admin ? el('div', { class: 'actions left' }, button('Delete it', { id: 'delete-item', on: { click: function () { deleteItem(i, used); } } }, 'quiet-danger')) : null
        ];
      }
    });
    // How long the gate screens show it, and whether a video loops.
    function playControls(i, admin) {
      var video = i.type === 'video';
      return el('div', { class: 'ask' },
        el('label', { for: 'item-seconds' }, 'Time on screen, in seconds'),
        el('div', { class: 'together' },
          el('input', { type: 'text', id: 'item-seconds', class: 'field short', inputmode: 'numeric', maxlength: '3', placeholder: String(AD_SECONDS.usual), value: seconds, disabled: !admin, on: { input: function (e) { seconds = e.target.value; }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); pressPlay(); } } } }),
          admin && !video ? button('Save', { id: 'save-playback', on: { click: pressPlay } }, 'primary') : null),
        el('p', { class: 'hint' }, (video ? 'How long before a gate screen moves on. The video under way plays to its end first, 10 minutes more at most. ' : 'How long a gate screen shows it. ') + 'From ' + AD_SECONDS.least + ' to ' + AD_SECONDS.most + '. Empty: the usual ' + AD_SECONDS.usual + '.'),
        video ? el('span', { class: 'over' }, 'When the video ends') : null,
        video ? choice({ id: 'item-loop', label: 'When the video ends', options: [{ value: 'on', label: isPlaylist(i) ? 'Loop the playlist' : 'Loop it' }, { value: 'off', label: 'Play it once, then move on' }], value: loops ? 'on' : 'off', disabled: !admin, pick: function (v) { loops = v === 'on'; draw(); } }) : null,
        admin && video ? el('div', { class: 'actions left' }, button('Save', { id: 'save-playback', on: { click: pressPlay } }, 'primary')) : null,
        line('playback'));
    }
    // v24275 — which flights it plays on, by where they go (playback.to): a
    // video about a city plays to the people going there, not to the ones
    // leaving it. It has its own Save, beside what it saves.
    function flightControls(admin) {
      var changed = function () { say('flights', '', ''); draw(); }, add = cities.length ? 'Add another city' : 'Add a city';
      return el('div', { class: 'ask', id: 'item-flights-part' },
        el('span', { class: 'over' }, 'Which flights'),
        choice({ id: 'item-flights', label: 'Which flights', options: [{ value: 'every', label: 'Every flight of the airline' }, { value: 'only', label: 'Only flights to these cities' }], value: only ? 'only' : 'every', disabled: !admin, pick: function (v) { only = v === 'only'; changed(); } }),
        only ? [
          el('p', { class: 'hint' }, 'It plays at the gate of a flight that goes there, or stops there on the way, at any airport.'),
          cities.length ? el('ul', { class: 'rows', 'aria-label': 'Cities picked' }, cities.map(function (c) {
            return el('li', {}, el('span', { class: 'row-words' }, el('b', {}, place(c))),
              admin ? button('Remove', { id: 'flight-off-' + c, 'aria-label': 'Remove ' + place(c), on: { click: function () { cities.splice(cities.indexOf(c), 1); changed(); focusAgain('save-flights'); } } }, 'quiet-danger') : null);
          })) : null,
          admin ? el('div', { class: 'ask' }, el('label', { for: 'flights-find' }, add),
            finder({ id: 'flights-find', label: add, hint: 'Type a name or code', free: /^[A-Z]{3}$/, none: 'No airport of ours by that name. Its own three-letter code works too: JFK, not NYC.',
              options: AIRPORTS.filter(function (a) { return cities.indexOf(a[0]) === -1; }),
              pick: function (c) { if (cities.indexOf(c) === -1) cities.push(c); changed(); } })) : null
        ] : null,
        admin ? el('div', { class: 'actions left' }, button('Save', { id: 'save-flights', 'aria-label': 'Save which flights', on: { click: pressFlights } }, 'primary')) : null,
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
      question({ title: '"' + itemName(i) + '" cannot be deleted', body: [logoWords(logos), logoInstead(logos)] });
      return;
    }
    question({
      title: 'Delete "' + itemName(i) + '"?', yes: 'Delete it',
      body: ['It is taken out of the library and its file is deleted. It cannot be brought back.',
        used.length ? 'It stops playing on the gate screens of ' + used.map(airlineName).join(', ') + '.' : '',
        i.category === 'airport-logo' ? (ready(state.logos) ? 'No airport has it as its logo.' : 'If an airport has it as its logo, it is not deleted.') : ''].filter(Boolean),
      run: function () {
        save({
          line: 'library', record: 'library', words: 'Deleted "' + itemName(i) + '" from the library.', busy: 'Deleting...',
          send: function () { return { method: 'DELETE', path: '/api/media-library/' + encodeURIComponent(i.id) }; },
          why: function (a) {
            var codes = a.status === 409 && a.data ? codesOf(a.data.airports) : [];
            if (codes.length) return 'Not deleted: ' + logoWords(codes).replace(/^It/, 'it') + ' ' + logoInstead(codes);
            // an airline logo the old staff menu put on the boards of an airport
            var airlines = a.status === 409 && a.data && Array.isArray(a.data.airlines) ? a.data.airlines.filter(function (u) { return u && codesOf([u.airport]).length; }) : [];
            return airlines.length ? 'Not deleted: the old staff menu on a board has it as the logo of ' + airlines.map(function (u) {
              return (u.airline ? airlineName(u.airline) : 'an airline') + ' at ' + place(codesOf([u.airport])[0]);
            }).join(', ') + '. Take it off there first. Then this one can be deleted.' : '';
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
          el('div', { class: 'ask' }, el('span', { class: 'over' }, 'What it is for'), choice({ id: 'file-kind', label: 'What it is for', options: UPLOAD_KINDS, value: kind, pick: function (v) { kind = v; panel.draw(); } })),
          el('div', { class: 'ask' }, el('span', { class: 'over' }, 'File'),
            el('div', { class: 'together' }, uploadButton('file', file ? 'Choose another' : 'Choose a file', fileTypes(kind), function (f) {
              file = f; if (!tidy(name)) name = f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
              var problem = fileProblem(f, kind);
              say('file', problem ? 'bad' : '', problem); panel.draw();
            }), file ? el('span', { class: 'quiet' }, file.name + ', ' + fileSize(file.size)) : null),
            el('p', { class: 'hint', id: 'file-words' }, fileWords(kind))),
          el('div', { class: 'ask' }, el('label', { for: 'file-name' }, 'Name'), el('input', { type: 'text', id: 'file-name', class: 'field', maxlength: '80', value: name, on: { input: function (e) { name = e.target.value; } } })),
          line('file'),
          el('div', { class: 'actions' }, button('Cancel', { on: { click: function () { panel.close(); } } }), button('Upload', { id: 'upload', on: { click: send } }, 'primary'))
        ];
      }
    });
    function send() {
      var problem = fileProblem(file, kind) || (tidy(name) ? '' : 'Give it a name.');
      if (problem) { say('file', 'bad', problem); return; }
      var label = tidy(name).slice(0, 80), sent = file, forWhat = kind;
      save({
        line: 'file', record: 'library', what: 'The file "' + label + '"', words: 'Added "' + label + '" to the library.' + (UPLOADED_WORDS[forWhat] || ''), busy: 'Uploading... Keep this page open.',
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
      if (ref && ref.problem) { say('youtube', 'bad', 'That is a YouTube mix or a list of your own, made for one viewer: a gate screen cannot play it. Use a playlist or a video.'); return; }
      if (!ref) { say('youtube', 'bad', 'That is not the address of a YouTube video or playlist. Copy it from its own page.'); return; }
      if (!label) { say('youtube', 'bad', 'Give it a name.'); return; }
      var id = ref.ytId, kind = ref.ytType === 'playlist' ? 'playlist' : 'video';
      save({
        line: 'youtube', record: 'library', what: 'The ' + kind + ' "' + label + '"', words: 'Added "' + label + '" to the library. Pick an airline above to play it.',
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
          el('div', { class: 'ask' }, el('label', { for: 'youtube-address' }, 'Address of the video or playlist'), el('input', { type: 'text', id: 'youtube-address', class: 'field', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://www.youtube.com/watch?v=...', value: address, on: { input: function (e) { address = e.target.value; }, keydown: enter } }),
            el('p', { class: 'hint' }, 'A playlist plays its videos one after the other on the gate screens.')),
          el('div', { class: 'ask' }, el('label', { for: 'youtube-name' }, 'Name'), el('input', { type: 'text', id: 'youtube-name', class: 'field', maxlength: '80', value: name, on: { input: function (e) { name = e.target.value; }, keydown: enter } })),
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
      }), playing.length ? null : el('span', { class: 'quiet' }, 'No airline plays an ad of yours yet.')),
      el('div', { class: 'ask' }, el('label', { for: 'ads-airline' }, playing.length ? 'Another airline' : 'Airline'),
        finder({ id: 'ads-airline', label: 'Airline', hint: 'Type a name or code', options: AIRLINES, free: /^[A-Z0-9]{2}$/, none: 'No airline by that name. Its two-letter code works too.', pick: function (c) { state.airline = c; state.lines.ads = null; draw(); } })),
      code ? el('div', { class: 'ads' },
        el('div', { class: 'between' }, el('h3', {}, airlineName(code)), admin ? button('Add from the library', { id: 'add-ads', on: { click: function () { adsPanel(code); } } }, 'primary') : null),
        ids.length ? ['videos', 'images'].map(function (slot) { return adsList(code, slot, admin); })
          : el('p', { class: 'quiet' }, 'Nothing of yours plays here yet. Its gate screens show their usual pages.')) : null,
      line('ads'),
      el('p', { class: 'hint' }, 'They take turns with the usual pages. ' + GATE_LATER + ' The YouTube streams play pictures only.')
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
    var what = slot === 'videos' ? 'videos' : 'pictures';
    return el('div', { class: 'ad-list' },
      el('h4', {}, slot === 'videos' ? 'Videos' : 'Pictures'),
      choice({ id: 'ads-mode-' + slot, label: 'How the ' + what + ' play', options: AD_MODES, value: mode, disabled: !admin, pick: function (v) { adsMode(code, slot, v); } }),
      el('p', { class: 'hint' }, mode === 'single' ? 'Only the main ad plays, every time the ' + what + ' come round.' + (adCities(itemById(main)).length ? ' On a flight it is not for, the first ad for that flight plays instead.' : '') : 'Each takes its turn, in this order, starting from the main ad.'),
      el('ul', { class: 'rows' }, list.map(function (id, k) {
        var i = itemById(id), n = from + k, name = i ? itemName(i) : 'it', isMain = id === main;
        return el('li', {}, i ? thumb(i) : null,
          el('span', { class: 'row-words' },
            el('b', {}, i ? itemName(i) : 'Not in the library any more', isMain ? el('span', { class: 'main-mark' }, ' ★ Main ad') : null),
            el('span', {}, i ? itemWords(i) + '. ' + playWords(i) + '.' : 'It does not play.')),
          admin ? el('span', { class: 'actions' },
            isMain || !i ? null : button('Make it the main ad', { id: 'ad-main-' + n, 'aria-label': 'Make ' + name + ' the main ad of ' + airlineName(code), on: { click: function () { adsMain(code, slot, id, name); } } }),
            k > 0 ? button('Up', { id: 'ad-up-' + n, 'aria-label': 'Move ' + name + ' up', on: { click: function () { adsMove(code, slot, id, -1, name); } } }) : null,
            k < list.length - 1 ? button('Down', { id: 'ad-down-' + n, 'aria-label': 'Move ' + name + ' down', on: { click: function () { adsMove(code, slot, id, 1, name); } } }) : null,
            button('Take off', { id: 'ad-off-' + n, 'aria-label': 'Take ' + (i ? itemName(i) : 'it') + ' off ' + airlineName(code), on: { click: function () { takeOff(code, id, i); } } }, 'quiet-danger')) : null);
      })));
  }
  function adsMode(code, slot, mode) {
    var key = code + '/' + slot, what = slot === 'videos' ? 'videos' : 'pictures';
    state.adModes[key] = mode; draw();
    // shown while it is saved; what the server kept is shown after, saved or not
    return adsChange(code, (mode === 'single' ? 'One ad only' : 'Take turns') + ' for the ' + what + ' of ' + airlineName(code) + '. ' + GATE_LATER,
      function (mine) { mine[slot].mode = mode; },
      function (ids, l) { return plainObject(l[slot]).mode === mode; })
      .then(function (ok) { delete state.adModes[key]; draw(); return ok; }, function () { delete state.adModes[key]; draw(); return false; });
  }
  function adsMain(code, slot, id, name) {
    return adsChange(code, '"' + name + '" is the main ad of ' + airlineName(code) + '. ' + GATE_LATER,
      function (mine) { if (mine[slot].itemIds.indexOf(id) !== -1) mine[slot].primaryId = id; },
      function (ids, l) { return plainObject(l[slot]).primaryId === id; });
  }
  function adsMove(code, slot, id, step, name) {
    var want = null;
    return adsChange(code, 'Moved "' + name + '" ' + (step < 0 ? 'up' : 'down') + ' for ' + airlineName(code) + '. ' + GATE_LATER,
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
      line: line || 'ads', record: 'ads', words: words, what: 'The ads of ' + airlineName(code),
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
      title: 'Take ' + (item ? '"' + itemName(item) + '"' : 'it') + ' off ' + airlineName(code) + '?', body: 'It stays in the library.', yes: 'Take it off',
      run: function () {
        adsChange(code, 'Taken off the gate screens of ' + airlineName(code) + '. They drop it within about 5 minutes.',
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
      title: 'Add ads for ' + airlineName(code), wide: true, focus: 'ads-words', typed: function () { return Object.keys(chosen).length > 0; }, draw: function () {
        var items = state.library.data.filter(function (i) { return (i.category || 'ads') === 'ads' && have.indexOf(i.id) === -1 && fold(i.label).indexOf(fold(words)) !== -1; });
        var picked = Object.keys(chosen);
        return [
          searchField({ id: 'ads-words', placeholder: 'Find by name', 'aria-label': 'Find an ad by name', value: words }, function (t) { words = t; panel.draw(); }),
          items.length ? el('ul', { class: 'grid' }, items.map(function (i) {
            return el('li', {}, el('label', { class: 'tile-button' + (chosen[i.id] ? ' on' : '') },
              el('input', { type: 'checkbox', id: 'ad-' + i.id, checked: !!chosen[i.id], on: { change: function (e) { if (e.target.checked) chosen[i.id] = i; else delete chosen[i.id]; panel.draw(); } } }),
              thumb(i), el('span', { class: 'thumb-name' }, itemName(i)), el('span', { class: 'thumb-words' }, itemWords(i))));
          })) : el('p', { class: 'quiet' }, 'Nothing to add. Put a picture or a video in the library first.'),
          line('ads-add'),
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.close(); } } }),
            button(picked.length ? 'Add ' + picked.length : 'Add', { id: 'ads-go', disabled: !picked.length, on: { click: go } }, 'primary'))
        ];
      }
    });
    function go() {
      var items = Object.keys(chosen).map(function (k) { return chosen[k]; });
      if (!items.length) return;
      adsChange(code, 'Saved for the gate screens of ' + airlineName(code) + ' at every airport. ' + GATE_LATER,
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
  function aRole(role) { return (role === 'admin' ? 'an ' : 'a ') + roleLabel(role); }
  function passwordRefusal(a) { return (a.status === 400 && a.data && PASSWORD_REFUSED[a.data.problem]) || ''; }
  function peopleView() {
    var top = heading('People', 'Who can sign in, and what they may do.', isAdmin());
    if (!isAdmin()) return [top, el('div', { class: 'card' }, el('p', { class: 'quiet' }, notReadLine('the list of people', 403)))];
    if (!ready(state.people)) return [top, waiting(state.people, 'the list of people', loadPeople)];
    var me = state.session.user.name;
    var list = state.people.data.filter(function (u) { return u && u.username; }).sort(function (a, b) { return String(a.username).localeCompare(String(b.username)); });
    return [top, el('div', { class: 'cards single' }, line('people'), el('section', { class: 'card', 'aria-label': 'People' },
      el('div', { class: 'between' }, el('h2', {}, count(list.length, 'person', 'people')), button('Add a person', { id: 'add-person', on: { click: personPanel } }, 'primary')),
      el('p', { class: 'hint' }, ROLE_WORDS),
      el('ul', { class: 'rows people' }, list.map(function (u) {
        var name = String(u.username), role = String(u.role || ''), draft = state.roleDrafts[name], mine = name === me, shown = tidy(u.displayName) || name;
        return el('li', {},
          el('span', { class: 'row-words' }, el('b', {}, shown), el('span', {}, 'Signs in as ' + name + (mine ? '. This is you.' : '.')),
            role === 'operator' ? el('span', { class: 'airports-words', id: 'airports-of-' + name }, airportsWords(u.airports)) : null,
            // under the name, so the buttons on the right keep their room
            draft && !mine ? el('span', { class: 'not-yet warn-words', id: 'role-not-yet-' + name }, 'Not saved yet') : null),
          mine ? el('span', { class: 'quiet' }, roleLabel(role)) : choice({ id: 'role-' + name, label: 'Role of ' + shown, options: ROLES, value: draft || role, pick: function (v) { if (v === role) delete state.roleDrafts[name]; else state.roleDrafts[name] = v; draw(); } }),
          el('span', { class: 'actions' },
            draft && !mine ? button('Save', { id: 'save-role-' + name, on: { click: function () { saveRole(name, shown, draft); } } }, 'primary') : null,
            role === 'operator' && !mine ? button('Airports', { id: 'airports-' + name, 'aria-label': 'The airports of ' + shown, on: { click: function () { airportsPanel(name, shown, u.airports); } } }) : null,
            button('New password', { id: 'password-' + name, 'aria-label': mine ? 'A new password for you' : 'A new password for ' + shown, on: { click: function () { passwordPanel(name, shown); } } }),
            mine ? null : button('Remove', { id: 'remove-person-' + name, 'aria-label': 'Remove ' + shown, on: { click: function () { removePerson(name, shown); } } }, 'quiet-danger')));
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
    return codes.length ? 'Manager of ' + codes.map(place).join(', ') + '.' : 'No airport yet, so they can change nothing.';
  }
  /** The airports a Manager may change, picked by an Admin. */
  function airportsPanel(name, shown, had) {
    var picked = codesOf(had);
    state.lines.airports = null;
    var press = function () {
      var sent = picked.slice();
      save({
        line: 'airports', record: 'person:' + name, what: 'The airports of ' + shown,
        words: sent.length ? 'Saved: ' + shown + ' is a Manager of ' + sent.map(place).join(', ') + '. It applies from the next thing they do.' : 'Saved: ' + shown + ' has no airport, so they can change nothing.',
        send: function () { return { method: 'PUT', path: '/auth/users/' + encodeURIComponent(name), body: { airports: sent } }; },
        kept: function (a) { return a.success === true && peopleNow(function (l) { return l.some(function (u) { return u.username === name && sameThing(codesOf(u.airports), sent); }); }); },
        after: function () { state.lines.people = state.lines.airports; state.lines.airports = null; panel.close(); }
      });
    };
    var panel = openPanel({
      title: 'The airports of ' + shown, focus: 'airports-find',
      typed: function () { return picked.slice().sort().join() !== codesOf(had).slice().sort().join(); },
      draw: function () {
        return [
          el('p', { class: 'quiet' }, shown + ' can change the look, the name and logo, and the screens of these airports, and nothing else.'),
          picked.length ? el('ul', { class: 'rows' }, picked.map(function (c) {
            return el('li', {}, el('span', { class: 'row-words' }, el('b', {}, place(c))),
              button('Take off', { id: 'airport-off-' + c, 'aria-label': 'Take ' + place(c) + ' off', on: { click: function () { picked.splice(picked.indexOf(c), 1); panel.draw(); } } }, 'quiet-danger'));
          })) : el('p', { class: 'quiet' }, 'No airport yet, so ' + shown + ' can change nothing.'),
          el('div', { class: 'ask' }, el('label', { for: 'airports-find' }, 'Add an airport'),
            finder({ id: 'airports-find', label: 'Add an airport', hint: 'Type a name or code', shown: '', none: 'No airport of ours by that name or code.',
              options: AIRPORTS.filter(function (a) { return picked.indexOf(a[0]) === -1; }),
              pick: function (c) { if (picked.indexOf(c) === -1) picked.push(c); panel.draw(); } })),
          line('airports'),
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.close(); } } }), button('Save', { id: 'save-airports', on: { click: press } }, 'primary'))
        ];
      }
    });
  }
  function lastAdmin(words) { return function (a) { return a.status === 409 ? 'Not saved: this is the last Admin, so it ' + words + '.' : ''; }; }
  var RANK = { viewer: 1, operator: 2, admin: 3 };
  function saveRole(name, shown, role) {
    var had = ((state.people && state.people.data) || []).filter(function (u) { return u && u.username === name; })[0];
    var lower = had && RANK[role] < (RANK[had.role] || 0);
    save({
      line: 'people', record: 'person:' + name, why: lastAdmin('has to stay an Admin'),
      // a lower role ends every sign-in they have (the server, at once)
      words: 'Saved: ' + shown + ' is ' + aRole(role) + '. ' + (lower ? 'They are signed out of every screen, within about a minute, and sign in again as ' + aRole(role) + '.' : 'It applies from the next thing they do, within about a minute.'),
      send: function () { return { method: 'PUT', path: '/auth/users/' + encodeURIComponent(name), body: { role: role } }; },
      kept: function (a) { return a.success === true && peopleNow(function (l) { return l.some(function (u) { return u.username === name && u.role === role; }); }); },
      done: function () { delete state.roleDrafts[name]; }
    });
  }
  function removePerson(name, shown) {
    question({
      title: 'Remove ' + shown + '?', body: ['They cannot sign in again, and a sign-in they have open stops at once.', 'It cannot be undone here.'], yes: 'Remove them',
      run: function () {
        save({
          line: 'people', record: 'person:' + name, words: 'Removed ' + shown + '. If they were signed in, that has stopped.', busy: 'Removing...', why: lastAdmin('cannot be removed'),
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
  function passwordFields(f, panel, label) {
    var field = function (id, words, key) {
      return el('div', { class: 'ask' }, el('label', { for: id }, words),
        el('input', { type: f.show ? 'text' : 'password', id: id, class: 'field', value: f[key], maxlength: '200', autocomplete: 'new-password', autocapitalize: 'none', spellcheck: 'false', on: { input: function (e) { f[key] = e.target.value; } } }));
    };
    return [
      field('pass-1', label, 'pass'), field('pass-2', 'The same password again', 'again'),
      el('p', { class: 'hint' }, '10 characters or more, with no space at the start or the end.'),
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
      if (problem) { say('person', 'bad', problem); return; }
      var secret = f.pass;
      save({
        line: 'person', record: 'person:' + name, what: 'Adding ' + shown, keep: false, busy: 'Adding...',
        words: 'Added ' + shown + ' as ' + aRole(role) + '. They sign in as ' + name + '.',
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
        return el('form', { class: 'stack-form', 'aria-label': 'Add a person', on: { submit: function (e) { e.preventDefault(); press(); } } },
          el('div', { class: 'ask' }, el('label', { for: 'person-name' }, 'User name'),
            el('input', { type: 'text', id: 'person-name', class: 'field', value: f.name, maxlength: '32', autocomplete: 'off', name: 'username', autocapitalize: 'none', spellcheck: 'false', on: { input: function (e) {
              var t = e.target, at = t.selectionStart, low = t.value.toLowerCase();
              if (low !== t.value) { t.value = low; try { t.setSelectionRange(at, at); } catch (x) {} }
              f.name = low;
            } } }),
            el('p', { class: 'hint' }, 'What they type to sign in: 2 to 32 small letters, numbers, dots, dashes or underscores, with no spaces.')),
          el('div', { class: 'ask' }, el('label', { for: 'person-shown' }, 'Name shown on this page'),
            el('input', { type: 'text', id: 'person-shown', class: 'field', value: f.shown, maxlength: '60', autocomplete: 'off', placeholder: 'Gate desk', on: { input: function (e) { f.shown = e.target.value; } } })),
          el('div', { class: 'ask' }, el('span', { class: 'over' }, 'Role'), choice({ id: 'person-role', label: 'Role', options: ROLES, value: f.role, pick: function (v) { f.role = v; panel.draw(); } })),
          passwordFields(f, layer, 'Password'),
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
      if (problem) { say('password', 'bad', problem); return; }
      var secret = f.pass;
      save({
        line: 'password', record: 'person:' + name, what: mine ? 'Your new password' : 'The new password of ' + shown, keep: false,
        words: mine ? 'Saved: your new password works now. Your other sign-ins have ended; this one goes on.' : 'Saved: ' + shown + ' has a new password. Their other sign-ins end now.',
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
    var panel = openPanel({
      title: mine ? 'A new password for you' : 'A new password for ' + shown, focus: 'pass-1', closed: function () { forget(f); },
      typed: function () { return !!(f.pass || f.again); },
      draw: function (layer) {
        return el('form', { class: 'stack-form', 'aria-label': mine ? 'A new password for you' : 'A new password for ' + shown, on: { submit: function (e) { e.preventDefault(); press(); } } },
          el('p', { class: 'quiet' }, mine ? 'Your other sign-ins end when it is saved. This one goes on.' : 'Their other sign-ins end when it is saved. Tell them the new password yourself.'),
          passwordFields(f, layer, 'New password'),
          line('password'),
          el('div', { class: 'actions foot' }, button('Cancel', { on: { click: function () { panel.close(); } } }), button('Save', { id: 'save-password', type: 'submit', on: { click: function (e) { if (e && e.preventDefault) e.preventDefault(); press(); } } }, 'primary')));
      }
    });
  }

  // ── SIGNING IN AND OUT ────────────────────────────────────────────────────
  var NOT_SENT = 'Not sent: sign in, then press Save again.';
  function showSignIn(why) {
    byId('app').hidden = true;
    byId('layers').hidden = true;
    var name, pass, go, said = el('p', { class: 'line' + (why ? ' bad' : ''), id: 'signin-line', role: 'alert' }, why || '');
    var press = function (e) {
      if (e && e.preventDefault) e.preventDefault();
      var who = name.value.trim(), secret = pass.value;
      if (!who || !secret) { tell('Type your name and your password.'); return; }
      go.disabled = true; tell('');
      ask('POST', '/auth/login', { username: who, password: secret }).then(function (a) {
        go.disabled = false;
        var user = a.data && a.data.user;
        if (outcome(a.status) !== 'ok' || !a.data || !a.data.token || !user) {
          tell(a.status === 401 ? 'Wrong name or password.' : a.status === 429 ? 'Too many tries. Wait a minute, then try again.' : a.status === 0 ? 'Cannot reach the server. Check the connection and try again.' : 'Signing in does not work right now. Try again in a minute.');
          pass.value = ''; pass.focus();
          return;
        }
        pass.value = '';
        var again = byId('signin-again');
        if (again && !again.checked && state.resend) { state.resend.changes.forEach(function (c) { report(c, 'bad', NOT_SENT); }); state.resend.changes = []; }
        signedIn({ token: String(a.data.token), ends: passEnds(a.data.token) || Date.now() + 86400000, user: { name: String(user.username || who.toLowerCase()), shown: String(user.displayName || ''), role: String(user.role || ''), airports: codesOf(user.airports) } });
      });
    };
    var tell = function (text) { said.className = 'line' + (text ? ' bad' : ''); said.textContent = text; };
    name = el('input', { type: 'text', id: 'signin-name', class: 'field', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', value: state.resend ? state.resend.user : '' });
    pass = el('input', { type: 'password', id: 'signin-pass', class: 'field', autocomplete: 'current-password' });
    go = button('Sign in', { type: 'submit', id: 'signin-go' }, 'primary');
    fill(byId('signin'), el('form', { class: 'signin', 'aria-label': 'Sign in', on: { submit: press } },
      el('div', { class: 'brand' }, el('span', { class: 'brand-mark' }, icon('brand')), el('span', { class: 'brand-word' }, 'Settings')),
      el('div', { class: 'ask' }, el('label', { for: 'signin-name' }, 'Name'), name),
      el('div', { class: 'ask' }, el('label', { for: 'signin-pass' }, 'Password'), pass),
      el('div', { id: 'signin-again-box' }),
      said, go, backButton('signin-back')));
    paintAgain();
    byId('signin').hidden = false;
    doc.title = 'Sign in - Settings';
    (state.resend ? pass : name).focus();
  }
  /** Back to the board from the sign-in box: what was not saved before the sign-in ended is asked about first. */
  function backFromSignIn() {
    var left = state.resend && (state.resend.changes.length || lookDrafts() || nameTyped() || tidy(state.setName) || Object.keys(state.roleDrafts).length);
    if (!left) { goToBoard(); return; }
    fill(byId('signin'), el('div', { class: 'signin', role: 'alertdialog', 'aria-labelledby': 'signin-ask' },
      el('h2', { id: 'signin-ask' }, 'Leave without saving?'),
      el('p', {}, 'You were signed out before something was saved. It is lost if you go back to the board now.'),
      button('Stay here', { id: 'signin-stay', on: { click: function () { showSignIn(''); } } }, 'primary'),
      button('Leave without saving', { id: 'signin-leave', on: { click: goToBoard } })));
    byId('signin-stay').focus();
  }
  /** The tick for the changes that wait, however many came in since. */
  function paintAgain() {
    var box = byId('signin-again-box');
    if (!box) return;
    var n = state.resend ? state.resend.changes.length : 0, was = byId('signin-again');
    fill(box, n ? el('label', { class: 'tick', for: 'signin-again' },
      el('input', { type: 'checkbox', id: 'signin-again', checked: was ? was.checked : true }),
      el('span', {}, n === 1 ? 'Send my change again' : 'Send my ' + n + ' changes again, in order')) : []);
  }
  function hideSignIn() {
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
    if (before) before.changes.forEach(function (c) { state.lines[HOMES[c.line] || c.line] = { kind: 'bad', text: 'Not sent: someone else signed in. Sign in, then press Save again.' }; });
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
    if (!canHere()) { state.drafts = {}; state.nameDraft = null; state.setName = ''; }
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

  return {
    start: start, tuning: tuning,
    lists: {
      AIRPORTS: AIRPORTS, THEMES: THEMES, FONTS: FONTS, ROW_SIZES: ROW_SIZES, VIDEO_EVERY: VIDEO_EVERY, LOGO_SIZES: LOGO_SIZES, WEATHER_ICONS: WEATHER_ICONS, FLOORS: FLOORS, ROW_COLOURS: ROW_COLOURS, AIRLINE_COLUMN: AIRLINE_COLUMN,
      SCREEN_BOARDS: SCREEN_BOARDS, SCREEN_LANGS: SCREEN_LANGS, SCREEN_VIEWS: SCREEN_VIEWS, SCREEN_TURNS: SCREEN_TURNS, SCREEN_BLOCKS: SCREEN_BLOCKS, BELT: BELT, ROLES: ROLES, MEDIA_KINDS: MEDIA_KINDS, UPLOAD_KINDS: UPLOAD_KINDS, LIMITS: LIMITS, SCREEN_CODE: SCREEN_CODE, GATE: GATE,
      COLOUR_KEYS: COLOUR_KEYS, COLOUR_PARTS: COLOUR_PARTS, AIRLINES: AIRLINES, AD_MODES: AD_MODES, AD_SECONDS: AD_SECONDS, AD_CITIES_MOST: AD_CITIES_MOST, TICKER_MESSAGES: TICKER_MESSAGES, DAY_NIGHT_LOOKS: DAY_NIGHT_LOOKS,
      BOARD_LANGS: BOARD_LANGS, QUEBEC: QUEBEC, ENGLISH_SPANISH: ENGLISH_SPANISH,
      SCREEN_BGS: SCREEN_BGS, SCREEN_BG_PICS_MAX: SCREEN_BG_PICS_MAX
    },
    words: { savedLine: savedLine, notSavedLine: notSavedLine, outcome: outcome, place: place, dockLists: dockLists, screenProblem: screenProblem, choicesProblem: choicesProblem, choicesWords: choicesWords, fileProblem: fileProblem, fileTypes: fileTypes, fileWords: fileWords, youtubeId: youtubeId, youtubeRef: youtubeRef, adSeconds: adSeconds, adCities: adCities, playWords: playWords, PASSWORD_REFUSED: PASSWORD_REFUSED, USER_NAME: USER_NAME, madePassword: madePassword, NOT_SENT: NOT_SENT, usualLangs: usualLangs, langsOf: langsOf, langsProblem: langsProblem },
    colours: { readable: readable, contrast: contrast },
    addresses: { API: API, PICTURES: PICTURES }
  };
});
