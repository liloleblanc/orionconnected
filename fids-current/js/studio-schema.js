(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioSchema = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCHEMA_VERSION = 1;
  const STORAGE_KEY = 'orion_studio_documents:v1';
  const DRAFT_KEY = 'orion_studio_active_draft:v1';
  // the Studio's other keys in this browser, by airport (studio.js)
  const PUBLISHED_KEY = 'orion_studio_published:v1';
  const SYNCED_KEY = 'orion_studio_synced:v1';
  const OFFERED_KEY = 'orion_studio_offered:v1';

  const DEFAULT_AIRPORT = Object.freeze({
    id: 'yqm',
    iata: 'YQM',
    name: 'Greater Moncton Roméo LeBlanc International Airport',
    timezone: 'America/Moncton',
    siteHost: 'yqm.orionconnected.com'
  });

  const DISPLAY_FAMILIES = Object.freeze({
    fids: { label: 'FIDS', description: 'Flight information displays', format: '1920 × 1080' },
    gids: { label: 'GIDS', description: 'Gate information displays', format: '1920 × 1080' },
    bids: { label: 'BIDS', description: 'Baggage information displays', format: '1920 × 1080' },
    checkin: { label: 'Check-in', description: 'Counter and common-use displays', format: '1920 × 1080' }
  });

  // A kind of screen that is gone: no new ones, and it goes on no TV. A design
  // saved as one keeps its kind, so that the start page can name it and delete
  // it; its parts are known to nobody and draw nothing.
  const RETIRED_FAMILIES = Object.freeze({
    baggage: { label: 'Baggage office' }
  });
  function has(table, key) { return typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key); }
  function isRetired(family) { return has(RETIRED_FAMILIES, family); }
  // the name of a kind of screen, for every design there is; '' for no kind
  function familyLabel(family) {
    return has(DISPLAY_FAMILIES, family) ? DISPLAY_FAMILIES[family].label : isRetired(family) ? RETIRED_FAMILIES[family].label : '';
  }

  const LANGUAGES = Object.freeze([
    { code: 'en', label: 'English', direction: 'ltr' },
    { code: 'fr', label: 'Français', direction: 'ltr' },
    { code: 'ar', label: 'العربية', direction: 'rtl' },
    { code: 'es', label: 'Español', direction: 'ltr' },
    { code: 'de', label: 'Deutsch', direction: 'ltr' },
    { code: 'it', label: 'Italiano', direction: 'ltr' },
    { code: 'pt', label: 'Português', direction: 'ltr' },
    { code: 'zh', label: '中文', direction: 'ltr' },
    { code: 'ja', label: '日本語', direction: 'ltr' }
  ]);

  const MODULE_REGISTRY = Object.freeze({
    fids: [
      { type: 'airport-header', label: 'Airport header', description: 'Logo, title and clock', keepSafe: false, layout: { x: 0, y: 0, w: 100, h: 20 } },
      { type: 'flight-table', label: 'Departures table', description: 'Live flight rows', legacyType: 'flightList', layout: { x: 2, y: 23, w: 63, h: 64 } },
      { type: 'advertisement', label: 'Advertisement zone', description: 'Campaign playlist', legacyType: 'ad', layout: { x: 67.5, y: 23, w: 30.5, h: 64 } },
      { type: 'weather', label: 'Destination weather', description: 'Live conditions and outlook', keepSafe: false, layout: { x: 0, y: 90, w: 100, h: 10 } }
    ],
    gids: [
      { type: 'airport-header', label: 'Airport header', description: 'Logo, title and clock', keepSafe: false, layout: { x: 0, y: 0, w: 100, h: 20 } },
      { type: 'gate-flight', label: 'Gate flight', description: 'Assigned flight and gate', layout: { x: 2, y: 23, w: 63, h: 64 } },
      { type: 'destination-weather', label: 'Arrival weather', description: 'Destination conditions', layout: { x: 67.5, y: 23, w: 30.5, h: 64 } },
      { type: 'boarding-state', label: 'Boarding state', description: 'Operational takeover states', legacyType: 'message', keepSafe: false, layout: { x: 0, y: 90, w: 100, h: 10 } },
      { type: 'advertisement', label: 'Advertisement zone', description: 'Campaign playlist', legacyType: 'ad', defaultEnabled: false, layout: { x: 67.5, y: 23, w: 30.5, h: 40 } }
    ],
    bids: [
      { type: 'airport-header', label: 'Airport header', description: 'Logo, title and clock', keepSafe: false, layout: { x: 0, y: 0, w: 100, h: 20 } },
      { type: 'claim-table', label: 'Claim table', description: 'Arrivals and belt assignments', legacyType: 'flightList', layout: { x: 2, y: 23, w: 63, h: 64 } },
      { type: 'belt-hero', label: 'Belt hero', description: 'Featured flight and belt', layout: { x: 67.5, y: 23, w: 30.5, h: 64 } },
      { type: 'oversize-message', label: 'Oversize message', description: 'Passenger direction', legacyType: 'message', keepSafe: false, layout: { x: 0, y: 90, w: 100, h: 10 } }
    ],
    checkin: [
      { type: 'airline-brand', label: 'Airline', description: 'The logo and name of the airline, and the clock', keepSafe: false, layout: { x: 0, y: 0, w: 100, h: 18 } },
      { type: 'flight-assignment', label: 'Next flights', description: 'The next departures of the airline', layout: { x: 2, y: 20, w: 96, h: 38 } },
      { type: 'counter-status', label: 'Counters', description: 'Which counters are open or closed', ask: 'Which counters?', layout: { x: 2, y: 60, w: 96, h: 28 } },
      { type: 'queue-guidance', label: 'Queue message', description: 'Your own words for the queue; with none, the TV shows nothing here', ask: 'Words for the queue?', layout: { x: 2, y: 90, w: 47.5, h: 8 } },
      { type: 'passenger-message', label: 'Passenger message', description: 'A line for the passengers, in the languages of the screen', legacyType: 'message', layout: { x: 50.5, y: 90, w: 47.5, h: 8 } }
    ]
  });

  // ── A CHECK-IN SCREEN SHAPED BY STAFF (v24287) ───────────────────────────
  // What staff may choose for the whole of a check-in screen, kept on its
  // canvas (it is the screen's, not a part's: deleting a part loses none of
  // it), and what each may be. The first of each list is the screen as it was
  // before: a design that names none of them is drawn exactly as then. The
  // server holds the same lists (workers/fids-proxy.js STUDIO_CHECKIN_LOOK;
  // tests/studio-on-tvs.test.js keeps them equal).
  //   corners  every corner of the screen rounded, or square
  //   arrange  where its parts stand (CHECKIN_ARRANGE below)
  //   font     a typeface of the boards (the Letters page of a board design);
  //            none is the airport's
  //   paint    its own colours { band, rows, words }; none is the airline's
  //            (with no airline, the airport's)
  const CHECKIN_LOOK = Object.freeze({
    corners: Object.freeze(['round', 'square']),
    arrange: Object.freeze(['flights-top', 'counters-top', 'side']),
    paint: Object.freeze(['band', 'rows', 'words']),
    // the typefaces of the boards (studio-render.js CK_FONTS, the Letters page
    // of a board design, the server's BULK_FONT_KEYS)
    font: Object.freeze(['orion-nord', 'ac-heritage', 'possibility', 'ac-nord-display', 'ac-nord-text',
      'ac-nord-display-regular', 'ac-nord-display-medium', 'ac-nord-display-bold', 'ac-nord-display-heavy',
      'ac-nord-text-light', 'ac-nord-text-regular', 'ac-nord-text-italic', 'ac-nord-text-medium', 'ac-nord-text-bold', 'ac-nord-text-heavy',
      'bricolage', 'bricolage-semicond', 'bricolage-cond',
      'cabinet', 'cabinet-light', 'cabinet-medium', 'cabinet-bold', 'cabinet-extrabold', 'cabinet-black'])
  });
  // The pieces of the Next flights that can be left out (props.columns, as the
  // older flight table has it: false is left out). The flight, its logo and its
  // number, always stays. heads: the row of column titles (in boxes, the
  // titles over the time, the gate and the status).
  const CHECKIN_COLUMNS = Object.freeze(['time', 'destination', 'gate', 'status', 'heads']);
  // The flights as rows of the list, or one box for each flight (props.view).
  const CHECKIN_VIEWS = Object.freeze(['rows', 'boxes']);
  // The pieces of the header that can be left out (false is left out); the
  // airline, its logo or its name, always stays.
  const CHECKIN_HEAD_PIECES = Object.freeze(['showClock', 'showDate', 'showCounters', 'showTitle']);
  // Where each part stands in each arrangement: the header across the top and
  // the messages along the foot in all three.
  const CHECKIN_FOOT = { 'queue-guidance': { x: 2, y: 90, w: 47.5, h: 8 }, 'passenger-message': { x: 50.5, y: 90, w: 47.5, h: 8 } };
  const CHECKIN_ARRANGE = Object.freeze({
    'flights-top': Object.assign({ 'airline-brand': { x: 0, y: 0, w: 100, h: 18 }, 'flight-assignment': { x: 2, y: 20, w: 96, h: 38 }, 'counter-status': { x: 2, y: 60, w: 96, h: 28 } }, CHECKIN_FOOT),
    'counters-top': Object.assign({ 'airline-brand': { x: 0, y: 0, w: 100, h: 18 }, 'counter-status': { x: 2, y: 20, w: 96, h: 28 }, 'flight-assignment': { x: 2, y: 50, w: 96, h: 38 } }, CHECKIN_FOOT),
    side: Object.assign({ 'airline-brand': { x: 0, y: 0, w: 100, h: 18 }, 'flight-assignment': { x: 2, y: 20, w: 62, h: 68 }, 'counter-status': { x: 66, y: 20, w: 32, h: 68 } }, CHECKIN_FOOT)
  });
  function hexColour(value) { return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : ''; }
  // Why the server would refuse what a check-in canvas holds ('' when it keeps
  // it): the same words as workers/fids-proxy.js studioCheckinLook.
  const CHECKIN_PAINT_SAID = { band: 'The header band colour', rows: 'The rows colour', words: 'The words colour' };
  function checkinLookProblem(canvas) {
    const c = canvas && typeof canvas === 'object' ? canvas : {};
    const set = function (v) { return v !== undefined && v !== null && v !== ''; };
    if (set(c.corners) && CHECKIN_LOOK.corners.indexOf(c.corners) === -1) return 'The corners can only be round or square';
    if (set(c.arrange) && CHECKIN_LOOK.arrange.indexOf(c.arrange) === -1) return 'The layout can only be flights-top, counters-top or side';
    if (set(c.font) && CHECKIN_LOOK.font.indexOf(c.font) === -1) return 'The letters can only be a typeface of the boards';
    if (c.paint !== undefined && c.paint !== null) {
      if (typeof c.paint !== 'object' || Array.isArray(c.paint)) return 'The own colours must be a header band, rows and words colour';
      const bad = CHECKIN_LOOK.paint.find(function (key) { return !hexColour(c.paint[key]); });
      if (bad) return CHECKIN_PAINT_SAID[bad] + ' must be a colour like #1A2B3C';
    }
    return '';
  }
  // What a check-in screen has chosen, as it is drawn: a value that is not one
  // of the lists is not drawn (the server refuses it before it is kept).
  function checkinLook(canvas) {
    const source = canvas && typeof canvas === 'object' ? canvas : {};
    const one = function (key) { return CHECKIN_LOOK[key].indexOf(source[key]) !== -1 ? source[key] : CHECKIN_LOOK[key][0]; };
    const own = source.paint && typeof source.paint === 'object' && !Array.isArray(source.paint) ? source.paint : null;
    const paint = own && CHECKIN_LOOK.paint.every(function (key) { return hexColour(own[key]); }) ? { band: hexColour(own.band), rows: hexColour(own.rows), words: hexColour(own.words) } : null;
    return { corners: one('corners'), arrange: one('arrange'), font: CHECKIN_LOOK.font.indexOf(source.font) !== -1 ? source.font : '', paint: paint };
  }
  // where a part of a check-in screen stands in an arrangement (a copy)
  function checkinSpot(arrange, type) {
    const spots = CHECKIN_ARRANGE[CHECKIN_LOOK.arrange.indexOf(arrange) !== -1 ? arrange : 'flights-top'];
    return spots[type] ? Object.assign({}, spots[type]) : null;
  }
  // which pieces of the Next flights are shown: { time, destination, gate, status, heads }
  function checkinColumns(props) {
    const off = props && props.columns && typeof props.columns === 'object' && !Array.isArray(props.columns) ? props.columns : {};
    const shown = {};
    CHECKIN_COLUMNS.forEach(function (key) { shown[key] = off[key] !== false; });
    return shown;
  }

  const FALLBACK_LAYOUT = Object.freeze({ x: 30, y: 30, w: 40, h: 30 });

  const BUILDING_BLOCKS = Object.freeze([
    { type: 'text', label: 'Text', description: 'Words on screen, with live tokens', legacyType: 'message', layout: { x: 6, y: 42, w: 34, h: 12 } },
    { type: 'box', label: 'Box', description: 'Colour block, band or angled shape', layout: { x: 6, y: 28, w: 22, h: 22 } },
    { type: 'image', label: 'Image', description: 'A picture or a logo', layout: { x: 62, y: 28, w: 26, h: 30 } },
    { type: 'clock', label: 'Clock', description: 'Airport local time', layout: { x: 68, y: 6, w: 26, h: 14 } }
  ]);

  function blockDefinition(type) {
    return BUILDING_BLOCKS.find(function (item) { return item.type === type; }) || null;
  }

  // ── A SCREEN BUILT FROM PIECES (v24307) ─────────────────────────────────
  // What a screen made from empty can hold besides its own words, pictures,
  // clocks and boxes. The parts of the ready screens above stay what a ready
  // screen starts with; these are put on one by one, on a flight list, a gate
  // or a belt (a check-in screen keeps its own parts, which list the flights
  // of its airline).
  //   flight-piece   one fact of the flight of the screen, big: which one is
  //                  its props.shows, one of FLIGHT_FACTS
  //   logo           (v24308) the logo of the airport, which fills in by
  //                  itself, or that of the company that runs the screens,
  //                  chosen once for the airport and the same on every screen:
  //                  whose it is, is its props.whose, one of LOGO_OWNERS. A
  //                  check-in screen takes it too
  //   city-photo     (v24308) the photo of the city of the flight
  //   earth-map      (v24317) the Earth as it is now, with the way of the
  //                  flights of the screen (props.route: 'list', the usual of a
  //                  flight list) or of its next one ('one', the usual of a
  //                  gate and a belt), or the planet alone ('none', the usual
  //                  all over a screen, under its other parts: earthRoute)
  //   checkin-steps  (v24310) the three steps of check-in, with a picture each:
  //                  online, the bags, security. Which of them, is its
  //                  props.stepOnline, stepBags and stepSecurity (false: not);
  //                  from when the first can be done, its props.sayHours
  // OPEN_PARTS: what a kind of screen can hold beside its own parts (the list
  // of a gate is that of its own flights). The server holds the same lists
  // (workers/fids-proxy.js STUDIO_OPEN_TYPES, and `shows` in its
  // STUDIO_PROP_RULES; tests/studio-live-pieces.test.js keeps them equal).
  const OPEN_PARTS = Object.freeze({
    fids: Object.freeze(['flight-piece', 'claim-table', 'logo', 'city-photo', 'checkin-steps', 'earth-map', 'sign']),
    gids: Object.freeze(['flight-piece', 'flight-table', 'logo', 'city-photo', 'earth-map', 'sign']),
    bids: Object.freeze(['flight-piece', 'flight-table', 'advertisement', 'logo', 'city-photo', 'earth-map', 'sign']),
    checkin: Object.freeze(['logo', 'checkin-steps', 'head-piece', 'sign'])
  });
  // v24334 - A SIGN, as the boards have them beside a flight: one of the drawings
  // of the boards, the badge of the airline of the flight, the code of the airport
  // it goes to or comes from, or a circle with nothing in it (props.shows)
  //   round     the circle it stands in: 'shine' with a light on it, as on the
  //             signs of a gate (the usual), 'plain', or 'none'
  //   fill      the colour of that circle; fillFrom 'airline': the one the signs of
  //             the airline of the flight have
  //   points    where the arrow points to
  // (a check-in screen has no flight of its own: the drawings and the circle alone)
  const SIGNS = Object.freeze(['plane', 'takeoff', 'landing', 'clock', 'alarm', 'ticket', 'bags', 'people', 'home', 'arrow']);
  const SIGN_FACTS = Object.freeze(SIGNS.concat(['emblem', 'code', 'circle']));
  const SIGN_ROUNDS = Object.freeze(['shine', 'plain', 'none']);
  const SIGN_POINTS = Object.freeze(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']);
  function signFacts(family) { return hasPieces(family) ? SIGN_FACTS : SIGN_FACTS.filter(function (fact) { return fact !== 'emblem' && fact !== 'code'; }); }
  function signShows(props) { return props && SIGN_FACTS.indexOf(props.shows) !== -1 ? props.shows : 'plane'; }
  function signRound(props) { const way = props && SIGN_ROUNDS.indexOf(props.round) !== -1 ? props.round : 'shine'; return way === 'none' && signShows(props) === 'circle' ? 'plain' : way; }
  // v24330 - THE HEADER OF A CHECK-IN SCREEN IN PIECES: a head-piece is one
  // thing of it, anywhere on the screen and of any size (props.shows):
  //   airline    the logo or the name of the airline of the screen
  //   title      the word Check-in
  //   counters   the numbers of the counters, those of every counter sign
  //   time, date the clock of the airport
  //   sign       the small boarding pass
  // The header itself keeps its ground, in the colours of the airline and in the
  // dress of the season, with nothing written on it (props.bare).
  const HEAD_FACTS = Object.freeze(['airline', 'title', 'counters', 'time', 'date', 'sign']);
  function headShows(props) { return props && HEAD_FACTS.indexOf(props.shows) !== -1 ? props.shows : 'title'; }
  const LOGO_OWNERS = Object.freeze(['airport', 'own']);
  // the kinds of screen built from the pieces of a flight: an empty one of
  // these starts in the letters of the boards (madeFromEmpty)
  function hasPieces(family) { return (OPEN_PARTS[family] || []).indexOf('flight-piece') !== -1; }
  // v24310 - three more, of a gate alone, each a small picture of its own in
  // the size of its box: todo is what a passenger does now, steps the way of
  // the flight one under the other, aircraft the aeroplane it goes with.
  const GATE_FACTS = Object.freeze(['todo', 'steps', 'aircraft']);
  // v24323 - A PIECE TAKEN APART (studio-apart.js): a part that shows one of the
  // things a piece of the flight is made of (props.only), still of its flight:
  //   title   the words over it
  //   value   all but its title
  //   bare    its number or its word alone: no picture, no unit, no small words
  //   under   the small words under it, or the unit that stands there
  //   icon    the picture of the weather
  // v24331 - and of what only a gate shows: of What to do now its sign (icon),
  // its words (value) or, of those, the word of the moment (title) and what to do
  // (under); of the aeroplane its picture, the words over it, its name and where it
  // comes from; of the steps one step (props.step), and of that one its sign, its
  // name, its small line, its time and
  //   light   the light behind it, while the flight is at that step
  // Of the steps of check-in a picture, its words (value), from when (under), and
  //   line    the arrow to the next one
  const PIECE_ONLY = Object.freeze(['title', 'value', 'bare', 'under', 'icon', 'light', 'line']);
  const FLIGHT_STEPS = Object.freeze(['aircraft', 'boarding', 'closes', 'departure', 'arrival']);
  function stepOf(props) { return props && props.shows === 'steps' && FLIGHT_STEPS.indexOf(props.step) !== -1 ? props.step : ''; }
  // (beside its words or over them: props.stand)
  const STANDS = Object.freeze(['over', 'beside']);
  // whether a part shows one of the things of another
  function ofAPart(props) { return !!(pieceOnly(props) || stepOf(props)); }
  function pieceOnly(props) { return props && PIECE_ONLY.indexOf(props.only) !== -1 ? props.only : ''; }
  // the largest letters of a part, in hundredths of the width of the screen: the
  // number of a card fills its box, and is as large when it is a part of its own
  // v24328 - LETTERS: a part with words can have a typeface of its own
  // (props.font, one of the boards: CHECKIN_LOOK.font; 'airport' in a look: that
  // of the airport again), and letters as large as its place holds
  // (props.fitFull). The server keeps the same (STUDIO_LETTERS).
  const LETTERS = Object.freeze({
    font: Object.freeze(['text', 'clock', 'flight-piece', 'flight-table', 'claim-table', 'advertisement', 'checkin-steps', 'head-piece', 'sign']),
    fitFull: Object.freeze(['text', 'clock', 'flight-piece', 'head-piece']),
    uppercase: Object.freeze(['text', 'flight-piece', 'head-piece']),
    clock: Object.freeze(['lineUp', 'thick', 'dateColor', 'dateShare']),
    least: 1, most: 60
  });
  // (v24332: the letters a screen made before v24307 has: those of the page. What
  // its ready parts are made of keeps them, until staff choose others)
  const OLDER_LETTERS = 'older';
  function fontOf(type, props) {
    const own = props && props.font;
    return LETTERS.font.indexOf(type) !== -1 && typeof own === 'string' && (own === OLDER_LETTERS || CHECKIN_LOOK.font.indexOf(own) !== -1) ? own : '';
  }
  // (of a piece of the flight: one thing of it alone. A whole one that fills its
  // box is a card, fitBox)
  function fillsFull(type, props) { return !!props && props.fitFull === true && LETTERS.fitFull.indexOf(type) !== -1 && (type !== 'flight-piece' || !!pieceOnly(props)); }
  function lettersMost() { return LETTERS.most; }
  // v24333 - TWO LANGUAGES TOGETHER (props.halves), as the boards say them: Gate |
  // Porte. 'side' beside each other, 'under' one under the other; 'turn', the
  // usual, one after the other. Words that staff typed, a clock with its date, and
  // a piece of the flight: what is no word (a time, a number, a city) is said once,
  // in the first language. (A check-in screen always says two, in its own way.)
  const BOTH = Object.freeze(['turn', 'side', 'under']);
  // v24334 - WORDS THAT MOVE PAST on one line, as at the foot of the boards
  // (props.moves): how fast
  const MOVES = Object.freeze(['slow', 'normal', 'fast']);
  function movesOf(type, props) { return type === 'text' && props && MOVES.indexOf(props.moves) !== -1 ? props.moves : ''; }
  // (a part that stands in for another one says them in the way it can)
  function bothOf(type, props, family) {
    if (family === 'checkin' || !props || props.halves !== 'side' && props.halves !== 'under') return '';
    const ways = bothWays(type, props);
    return ways.indexOf(props.halves) !== -1 ? props.halves : ways[1] || '';
  }
  // the ways a part can say them (none: it has no words, or they turn)
  function bothWays(type, props) {
    // (words that move past say every language of the screen, one after the other)
    if (movesOf(type, props)) return [];
    if (type === 'text' || type === 'clock') return BOTH;
    if (type === 'flight-table') return props.later === true ? ['turn', 'side'] : [];
    const only = pieceOnly(props);
    if (type !== 'flight-piece' || props.shows === 'logo' || ['icon', 'light', 'line'].indexOf(only) !== -1) return [];
    // (the title over a card is one line: only a status by itself, or one thing taken
    // from a card, can stand under each other)
    if (GATE_FACTS.indexOf(props.shows) === -1) return only || props.shows === 'status' ? BOTH : ['turn', 'side'];
    if (only === 'title') return BOTH;
    // (What to do now is long: one under the other)
    if (props.shows === 'todo') return only === 'under' ? BOTH : ['turn', 'under'];
    return ['turn', 'side'];
  }
  // v24329 - THE LOGOS AN AIRPORT GAVE ITS SCREENS: one for itself on every
  // screen of the Studio, the white one that goes with a logo, and another logo
  // for an airline (its square, its name, its name in white). The server keeps
  // them beside the designs (STUDIO_KIT). And how an advert shows several of its
  // pictures at once (props.together), and a logo as a name (props.logoAs).
  const KIT = Object.freeze({ whites: 40, airlines: 60, cuts: Object.freeze(['square', 'name', 'nameWhite']) });
  const LETTERED = 'name';   // (props.logoAs: with its name in letters)
  const TOGETHER = Object.freeze([2, 3, 4, 6]);
  function togetherOf(props) { const many = Number(props && props.together); return TOGETHER.indexOf(many) !== -1 ? many : 0; }
  // whether a piece says its fact (and not what stands over or under it)
  function saysFact(props) { return ['title', 'under', 'icon', 'light', 'line'].indexOf(pieceOnly(props)) === -1; }
  // (v24310: which of them stands in the place of the minutes to boarding while
  // there is nothing to count, where staff chose it: props.instead)
  const NO_MINUTES = 'todo';
  const FLIGHT_FACTS = Object.freeze(['logo', 'airline', 'flight', 'city', 'gate', 'belt', 'status', 'time', 'boarding', 'countdown', 'weather', 'localtime'].concat(GATE_FACTS));
  // The flight of a screen: the next departure of its gate on a gate screen,
  // the arrival of its belt on a belt screen, and on a flight list the next
  // departure, or the next arrival where the piece says so.
  function flightSide(family, props) {
    if (family === 'gids') return 'departures';
    if (family === 'bids') return 'arrivals';
    return props && props.direction === 'arrivals' ? 'arrivals' : 'departures';
  }
  // The facts there are of a departure and of an arrival, in the order they
  // are offered. An arrival has a belt and no boarding, and the weather and
  // the time are those of the city a flight goes to. What only a gate has is
  // given when the kind of screen is said, and is one (family).
  function flightFacts(side, family) {
    const out = side === 'arrivals' ? ['gate', 'boarding', 'countdown', 'weather', 'localtime'] : ['belt'];
    return FLIGHT_FACTS.filter(function (fact) { return out.indexOf(fact) === -1 && (GATE_FACTS.indexOf(fact) === -1 || family === 'gids'); });
  }
  // v24310 - A SCREEN THAT FOLLOWS ONE FLIGHT, the next of its gate or the one
  // of its belt. Such a screen can take the colour of the airline of that
  // flight: as its background (canvas.backgroundFrom), for a colour box
  // (props.fillFrom) and behind a piece (props.surface, props.plate), each
  // with this word. The colour the design has without it stays beside it, for
  // the moments with no flight and for an airline with no colour.
  const AIRLINE_COLOUR = 'airline';
  // v24334 - a Colour box can have the bright one of its two colours as well: the
  // tile of the gate and the line under a title, on the signs of a gate
  const AIRLINE_BRIGHT = 'accent';
  // v24335 - THE COLOURS OF THE AIRPORT (fillFrom of a box, on every screen): the
  // band of its flight list, with the light in its middle where its logo stands
  const AIRPORT_COLOURS = 'airport';
  function wearsTheAirport(type, props) { return type === 'box' && !!props && props.fillFrom === AIRPORT_COLOURS; }
  // (props.lit: the same band in the colour of staff)
  function isBand(type, props) { return wearsTheAirport(type, props) || type === 'box' && !!props && props.lit === true && (!props.fillFrom || props.fillFrom === 'none'); }
  function wearsTheirs(props) { return !!props && (props.fillFrom === AIRLINE_COLOUR || props.fillFrom === AIRLINE_BRIGHT); }
  // v24330 - and a thin box in the colour of the words of the header it stands on
  const INK_COLOUR = 'ink';
  // v24331 - and a box on a check-in screen that looks as the cards of that screen do
  const CARD_COLOUR = 'card';
  function followsOneFlight(family) { return family === 'gids' || family === 'bids'; }
  const EARTH_ROUTES = Object.freeze(['list', 'one', 'none']);
  function earthRoute(family, props, under) { const own = props && props.route; return EARTH_ROUTES.indexOf(own) !== -1 ? own : under ? 'none' : followsOneFlight(family) ? 'one' : 'list'; }

  // v24314 - A LIST WHOSE ROW STAFF LAY OUT THEMSELVES (props.row of a flight
  // list and of a list of belts). One row is drawn once: which facts of a
  // flight, where each stands in the row and how large, and every flight of the
  // list follows it. Places are in hundredths of the row, and the letters are as
  // high as their place. A list without it is drawn with its columns, as before.
  //   parts   { shows, x, y, w, h }, each fact once, and of each only what is
  //           not as usual: align (left), weight (700), color, sign (in a
  //           coloured box), word ("Gate" before its number), column (v24327: the
  //           colour of its whole column, rowColumns)
  //   heads   the line of titles over the list (false: none)
  //   caps    capital letters (false: as they are written)
  //   ground, ink, gap, round    the colours of a row, the room between two and
  //           its corners
  //   ground2, headGround, headInk    v24327: every other row, the line of titles
  // What tells a passenger of a final call, a new time or a cancelled flight can
  // be moved and never taken off (ROW_LISTS: what each list always has), nor made
  // too small to read (ROW_NEED). A list of belts may leave the time out, as the
  // template Baggage does: what its passengers need is the flight and the belt.
  // (The server holds the same: workers/fids-proxy.js STUDIO_ROW and studioRow;
  // tests/studio-own-rows.test.js keeps them equal.)
  // v24335 - and what else the flight boards have in a row: the code of the airport,
  // the weather there, and the new time beside the one that was planned
  const ROW_FACTS = Object.freeze(['logo', 'airline', 'city', 'code', 'flight', 'weather', 'gate', 'time', 'revised', 'status']);
  const ROW_LISTS = Object.freeze({ 'flight-table': Object.freeze(['city', 'flight', 'time', 'status']), 'claim-table': Object.freeze(['city', 'flight', 'status']),
    // v24330: the next flights of a check-in screen
    'flight-assignment': Object.freeze(['city', 'flight', 'time', 'status']) });
  const ROW_SIGNS = ROW_FACTS;
  const ROW_COLOURS = Object.freeze(['ground', 'ground2', 'ink', 'headGround', 'headInk']);
  const ROW_CHOICES = Object.freeze({ align: Object.freeze(['center', 'right']), weight: Object.freeze([400, 900]), gap: Object.freeze(['none', 'wide']), round: Object.freeze(['none', 'pill']) });
  const ROW_LEAST = Object.freeze({ w: 3, h: 5 });
  const ROW_NEED = Object.freeze({ city: Object.freeze({ w: 12, h: 5 }), flight: Object.freeze({ w: 8, h: 5 }), time: Object.freeze({ w: 8, h: 5 }), revised: Object.freeze({ w: 8, h: 5 }), status: Object.freeze({ w: 12, h: 5 }) });
  // (v24327: how high that is at least depends on the row: with few flights it
  // is high, and small letters are read in it. Up to these, in hundredths)
  const ROW_HIGH = Object.freeze({ need: 28, other: 16 });
  // the titles of a list with its columns: a row that opens as the list stands has them
  const ROW_TITLES = Object.freeze({ headGround: '#0c2136', headInk: '#4da3ff' });
  const ROW_COLOUR = /^#[0-9a-f]{6}$/i;
  function rowAlways(type) { return has(ROW_LISTS, type) ? ROW_LISTS[type] : []; }
  /** The least place a fact can have in the row. high: the place of the smallest
   *  letters that are read, in hundredths of this row (studio-render.js rowHigh);
   *  without it, what a row may hold at all. */
  function rowLeast(fact, high) {
    const need = has(ROW_NEED, fact), least = need ? ROW_NEED[fact] : ROW_LEAST;
    return high === undefined ? least : { w: least.w, h: Math.min(need ? ROW_HIGH.need : ROW_HIGH.other, Math.max(least.h, high)) };
  }
  /** A row as it is seen where its flights are more, or its list is lower, than
   *  when it was laid out: what would be too small to read is made higher, and
   *  with it what stands over or under it. */
  function rowSeen(row, high) {
    const low = function (part) { return rowLeast(part.shows, high).h / part.h; }, two = function (number) { return Math.round(number * 100) / 100; };
    if (!row.parts.some(function (part) { return low(part) > 1.001; })) return row;
    const parts = row.parts.slice();
    rowColumns(row).forEach(function (column) {
      const its = parts.filter(function (part) { return column.shows.indexOf(part.shows) !== -1; }), top = Math.min.apply(null, its.map(function (part) { return part.y; })), foot = Math.max.apply(null, its.map(function (part) { return part.y + part.h; }));
      const by = Math.min(Math.max.apply(null, [1].concat(its.map(low))), 100 / (foot - top)), from = Math.min(100 - (foot - top) * by, Math.max(0, (top + foot - (foot - top) * by) / 2));
      if (by > 1) its.forEach(function (part) { parts[parts.indexOf(part)] = Object.assign({}, part, { y: two(from + (part.y - top) * by), h: two(part.h * by) }); });
    });
    return Object.assign({}, row, { parts: parts });
  }
  /** The row of a list as it is drawn, or null for a list with its columns: one
   *  that is not whole is no row, and the list shows everything, as usual. */
  function rowOf(type, value) {
    if (!has(ROW_LISTS, type) || !value || typeof value !== 'object' || !Array.isArray(value.parts)) return null;
    const there = [], two = function (number) { return Math.round(number * 100) / 100; };
    const parts = value.parts.filter(function (part) {
      const good = !!part && typeof part === 'object' && ROW_FACTS.indexOf(part.shows) !== -1 && there.indexOf(part.shows) === -1 &&
        ['x', 'y', 'w', 'h'].every(function (key) { return typeof part[key] === 'number' && Number.isFinite(part[key]); });
      if (good) there.push(part.shows);
      return good;
    }).map(function (part) {
      const least = rowLeast(part.shows), w = Math.min(100, Math.max(least.w, part.w)), h = Math.min(100, Math.max(least.h, part.h));
      const out = { shows: part.shows, x: two(Math.min(100 - w, Math.max(0, part.x))), y: two(Math.min(100 - h, Math.max(0, part.y))), w: two(w), h: two(h) };
      if (ROW_CHOICES.align.indexOf(part.align) !== -1) out.align = part.align;
      if (ROW_CHOICES.weight.indexOf(part.weight) !== -1) out.weight = part.weight;
      ['color', 'column'].forEach(function (key) { if (typeof part[key] === 'string' && ROW_COLOUR.test(part[key])) out[key] = part[key].toLowerCase(); });
      if (part.sign === true && ROW_SIGNS.indexOf(part.shows) !== -1) out.sign = true;
      if (part.word === true && part.shows === 'gate') out.word = true;
      // (the name of the airline as its own logo)
      if (part.art === true && part.shows === 'airline') out.art = true;
      return out;
    });
    if (rowAlways(type).some(function (fact) { return there.indexOf(fact) === -1; })) return null;
    const row = { parts: parts };
    // ('apart': the titles are parts of their own, and their line is kept free)
    if (value.heads === false || value.heads === 'apart') row.heads = value.heads;
    if (value.caps === false) row.caps = false;
    // (the whole row in the colour of what it says: late, a final call, cancelled)
    if (value.states === true) row.states = true;
    ROW_COLOURS.forEach(function (key) { if (typeof value[key] === 'string' && ROW_COLOUR.test(value[key])) row[key] = value[key].toLowerCase(); });
    ['gap', 'round'].forEach(function (key) { if (ROW_CHOICES[key].indexOf(value[key]) !== -1) row[key] = value[key]; });
    return row;
  }
  // v24327 - THE COLUMNS OF A ROW: what stands over or under each other is one
  // column, as high as the row, with the colour that one thing in it has. It
  // goes halfway to the next one at most, and at the side to the edge of the row.
  //   { from, to, colour ('' for none), shows: the facts in it }
  function rowColumns(row) {
    const groups = [], two = function (number) { return Math.round(number * 100) / 100; };
    row.parts.slice().sort(function (a, b) { return a.x - b.x; }).forEach(function (part) {
      const last = groups[groups.length - 1];
      if (last && part.x < last.to - 0.3) { last.to = Math.max(last.to, part.x + part.w); last.parts.push(part); }
      else groups.push({ from: part.x, to: part.x + part.w, parts: [part] });
    });
    return groups.map(function (group, index) {
      const before = groups[index - 1], after = groups[index + 1], its = group.parts.find(function (part) { return !!part.column; });
      return {
        from: two(before ? Math.max((before.to + group.from) / 2, group.from - 1.2) : group.from <= 3 ? 0 : group.from - 1.2),
        to: two(after ? Math.min((group.to + after.from) / 2, group.to + 1.2) : group.to >= 97 ? 100 : group.to + 1.2),
        colour: its ? its.column : '', shows: group.parts.map(function (part) { return part.shows; })
      };
    });
  }
  // v24322 - WHAT STAFF PUT BEHIND A PART (props.behind): a colour of their own,
  // or a picture. In another look 'none' takes off what the usual look has.
  //   { colour: '#rrggbb' }              words, a clock, a piece, a logo
  //   { picture, shade?, focus? }        these and a Colour box
  // v24327 - and a list: it is seen between its rows, and a little through them
  // (studio-render.js rowGrounds), so the picture itself can be as light as it is.
  // shade is how much the picture is darkened (0 to 90): white words are read on
  // any photo from 60 on, and the colours of a status from 85 on, so a part with
  // words is never lighter than that, whatever a design says. focus is the part
  // of the picture that stays when it is cut to the shape of its place.
  // The server keeps the same (workers/fids-proxy.js STUDIO_BEHIND).
  const BEHIND = Object.freeze({
    types: Object.freeze(['box', 'text', 'clock', 'flight-piece', 'logo', 'flight-table', 'claim-table', 'head-piece']),
    focus: Object.freeze(['nw', 'n', 'ne', 'w', 'c', 'e', 'sw', 's', 'se']),
    shade: 90, pictures: 8
  });
  const BEHIND_WORDS = 60, BEHIND_STATUS = 85;
  function behindLeast(type, props) {
    const shows = props && props.shows;
    if (type === 'box' || type === 'logo' || type === 'flight-piece' && shows === 'logo' || type === 'head-piece' && shows === 'airline' || has(ROW_LISTS, type) && !(props && props.later === true)) return 0;
    return type === 'flight-piece' && ['status', 'todo', 'steps'].indexOf(shows) !== -1 ? BEHIND_STATUS : BEHIND_WORDS;
  }
  function behindOf(type, props) {
    const value = props && props.behind;
    if (BEHIND.types.indexOf(type) === -1 || !value || typeof value !== 'object' || Array.isArray(value)) return null;
    if (typeof value.picture === 'string' && value.picture) {
      const least = behindLeast(type, props), shade = typeof value.shade === 'number' && Number.isFinite(value.shade) ? value.shade : least;
      return { picture: value.picture, shade: Math.round(Math.min(BEHIND.shade, Math.max(least, shade))), focus: BEHIND.focus.indexOf(value.focus) !== -1 ? value.focus : 'c' };
    }
    return type !== 'box' && typeof value.colour === 'string' && ROW_COLOUR.test(value.colour) ? { colour: value.colour.toLowerCase() } : null;
  }
  // v24325 - A LINE ROUND A PART, AND ITS CORNERS (props.frame). In another look
  // 'none' takes it off.
  //   { line?, colour?, round? }        in hundredths of the width of the screen
  // The line is drawn over the part and takes no room: nothing in it moves. The
  // parts of ROUNDED have their corners in props.radius, as ever; frame.round is
  // for the others. The server keeps the same (workers/fids-proxy.js STUDIO_FRAME).
  const FRAME = Object.freeze({ line: 4, round: 20, rounded: Object.freeze(['box', 'image', 'city-photo', 'earth-map']) });
  function frameOf(type, props) {
    const value = props && props.frame, out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const number = function (key, most) { const n = value[key]; return typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.min(most, Math.max(0, n)) * 100) / 100 : 0; };
    if (number('line', FRAME.line)) { out.line = number('line', FRAME.line); out.colour = typeof value.colour === 'string' && ROW_COLOUR.test(value.colour) ? value.colour.toLowerCase() : '#ffffff'; }
    if (typeof value.round === 'number' && FRAME.rounded.indexOf(type) === -1) out.round = number('round', FRAME.round);
    return Object.keys(out).length ? out : null;
  }
  // how dark a picture, a photo or the background is made (0: as it is)
  function shadeOf(value) { return typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(BEHIND.shade, Math.max(0, value))) : 0; }
  // v24331 - WHICH WAY THE PIECES OF ONE PART STAND (props.reads, 'ltr:g3'): as
  // they did in a language that is read that way; g3 are the things that were one
  // part. In a language read the other way the whole part has its things the other
  // way round, and so have its pieces, within the room all of them take. What a
  // kind of part turns round by itself (words, clocks, lists) stays as it is.
  const READS = /^(ltr|rtl):(g[1-9]\d{0,3})$/;
  function readsOf(part) { const its = READS.exec(part && part.props && part.props.reads || ''); return its ? { way: its[1], group: its[2] } : null; }
  // (a piece of the flight that staff lined up at one side stays there)
  function turnsRound(module) { return module.type !== 'flight-piece' || GATE_FACTS.indexOf((module.props || {}).shows) !== -1 || ['left', 'right'].indexOf((module.props || {}).align) === -1; }
  function otherSide(type, family, props) {
    const out = {};
    if (type === 'box') { if (Number(props.skew)) out.skew = -Number(props.skew); } else if ((type !== 'text' || family === 'checkin') && type !== 'clock' && (props.align === 'left' || props.align === 'right')) out.align = props.align === 'left' ? 'right' : 'left';
    return out;
  }
  // the room the pieces of one part take: that of its ground, its list or its
  // picture; without one, that of the largest of them and of what stands near. A
  // piece that staff took away from there is not in it: it stays where they put it.
  function readRoom(all) {
    const first = all.slice().sort(function (a, b) { return b.layout.w * b.layout.h - a.layout.w * a.layout.h; })[0], room = Object.assign({}, first.layout), ground = ['flight-piece', 'text', 'clock', 'logo', 'head-piece', 'checkin-steps'].indexOf(first.type) === -1;
    if (ground) return { from: room.x, to: room.x + room.w, own: all.filter(function (part) { return part === first || onGround(part, first, all); }) };
    const wide = Math.max(3, room.w), high = Math.max(3, room.h), own = [first];
    for (let found = true; found;) {
      found = false;
      all.forEach(function (part) {
        const at = part.layout;
        if (own.indexOf(part) !== -1) return;
        if (at.x > room.x + room.w + wide + 0.05 || at.x + at.w < room.x - wide - 0.05 || at.y > room.y + room.h + high + 0.05 || at.y + at.h < room.y - high - 0.05) return;
        own.push(part); found = true;
        const right = Math.max(room.x + room.w, at.x + at.w), foot = Math.max(room.y + room.h, at.y + at.h);
        room.x = Math.min(room.x, at.x); room.y = Math.min(room.y, at.y); room.w = right - room.x; room.h = foot - room.y;
      });
    }
    return { from: room.x, to: room.x + room.w, own: own };
  }
  // (the ground or the list was pulled a little from under them: they are over it
  // still, and so is the line of titles of a list however far it stands from it)
  function onGround(part, ground, all) {
    const room = ground.layout, at = part.layout, middle = function (one) { return one.layout.y + one.layout.h / 2; }, x = at.x + at.w / 2, y = middle(part);
    const out = Math.max(room.x - x, x - room.x - room.w), off = Math.max(room.y - y, y - room.y - room.h), there = 2 * room.x + room.w - at.x - at.w;
    if (out > 1.5 && (out > 6 || there < -0.01 || there + at.w > 100.01)) return false;
    return off <= 14 || ['flight-table', 'claim-table', 'flight-assignment'].indexOf(ground.type) !== -1 && part.type === 'text' && all.filter(function (one) { return one.type === 'text' && Math.abs(middle(one) - y) < 1; }).length > 2;
  }
  // those parts as they stand in a language that is read this way; the same list
  // where nothing turns. (v24333: those that say two languages at once stand the
  // way the first of them is read, all the time: together)
  function readRound(parts, now, family, together) {
    const groups = {}, rooms = {}, fixed = {};
    if (together) parts.forEach(function (part) { const its = readsOf(part); if (its && bothOf(part.type, part.props, family)) fixed[its.group] = true; });
    const wayOf = function (its) { return fixed[its.group] ? together : now; };
    parts.forEach(function (part) { const its = readsOf(part); if (its && its.way !== wayOf(its) && part.layout) (groups[its.group] = groups[its.group] || []).push(part); });
    if (!Object.keys(groups).length) return parts;
    Object.keys(groups).forEach(function (name) { rooms[name] = readRoom(groups[name]); });
    return parts.map(function (part) {
      const its = readsOf(part), at = part.layout, way = its ? wayOf(its) : now;
      if (!its || its.way === way || !at) return part;
      if (rooms[its.group].own.indexOf(part) === -1) return Object.assign({}, part, { props: Object.assign({}, part.props, { reads: way + ':' + its.group }) });
      return Object.assign({}, part, { layout: Object.assign({}, at, { x: hundredths(rooms[its.group].from + rooms[its.group].to - at.x - at.w) }), props: Object.assign({}, part.props, otherSide(part.type, family, part.props), { reads: way + ':' + its.group }) });
    });
  }
  function hundredths(number) { return Math.round(number * 100) / 100; }
  // The same for the design itself, in every look: in the editor things are moved
  // where they are seen. It is the same design, said the other way round.
  function turnReading(doc, way, together) {
    if (!(doc.modules || []).some(function (part) { const its = readsOf(part); return !!its && (its.way !== way || !!together && its.way !== together); })) return false;
    const usual = readRound(doc.modules, way, doc.family, together);
    const looks = (doc.scenes || []).map(function (scene) {
      const own = scene.overrides || {}, there = doc.modules.map(function (part) { const its = own[part.id] || {}; return Object.assign({}, part, { layout: Object.assign({}, part.layout, its.layout), props: Object.assign({}, part.props, its.props) }); });
      return readRound(there, way, doc.family, together);
    });
    (doc.scenes || []).forEach(function (scene, index) {
      doc.modules.forEach(function (part, at) {
        if (!readsOf(part)) return;
        const entry = (scene.overrides || {})[part.id], now = looks[index][at];
        const own = Object.assign({}, entry), props = Object.assign({}, own.props);
        if (own.layout || Math.abs(now.layout.x - usual[at].layout.x) > 0.02) own.layout = now.layout;
        // (one that stands by itself in this look is lined up there as it was)
        ['align', 'skew'].forEach(function (key) { if (key in props || now.props[key] !== usual[at].props[key]) props[key] = now.props[key]; });
        if (Object.keys(props).length) own.props = props;
        if (Object.keys(own).length) { scene.overrides = scene.overrides || {}; scene.overrides[part.id] = own; }
      });
    });
    doc.modules.forEach(function (part, at) { if (readsOf(part)) { part.layout = usual[at].layout; part.props = usual[at].props; } });
    asUsual(doc);
    return true;
  }
  // (a piece that stands in a look where it stands in the usual one has no place of
  // its own there: it goes along when the usual look changes. Only looking at the
  // screen in Arabic leaves nothing behind)
  function asUsual(doc) {
    (doc.scenes || []).forEach(function (scene) {
      (doc.modules || []).forEach(function (part) {
        const entry = scene.overrides && scene.overrides[part.id];
        if (!entry || !readsOf(part)) return;
        if (entry.layout && ['x', 'y', 'w', 'h'].every(function (key) { return Math.abs(entry.layout[key] - part.layout[key]) <= 0.02; })) delete entry.layout;
        if (entry.props) { ['align', 'skew'].forEach(function (key) { if (key in entry.props && entry.props[key] === part.props[key]) delete entry.props[key]; }); if (!Object.keys(entry.props).length) delete entry.props; }
        if (!Object.keys(entry).length) delete scene.overrides[part.id];
      });
    });
  }
  // things that come as new ones (a copy, another screen): one of their own each
  function readsFresh(parts, doc) {
    const used = (doc.modules || []).map(function (part) { return (readsOf(part) || {}).group; }), names = {};
    const free = function () { let number = 1; while (used.indexOf('g' + number) !== -1) number += 1; used.push('g' + number); return 'g' + number; };
    return parts.map(function (part) {
      const its = readsOf(part);
      if (!its) return part;
      names[its.group] = names[its.group] || free();
      return Object.assign({}, part, { props: Object.assign({}, part.props, { reads: its.way + ':' + names[its.group] }) });
    });
  }
  // v24325 - how narrow and low a part can be, in hundredths of the screen: a
  // Colour box is a line too; v24331: words are as low as one line of the smallest
  // letters of a list, its titles can be parts of their own
  // v24331 - THE LINE OF TITLES OF A LIST IN A ROW OF ITS OWN, in hundredths of the
  // width of the screen: of a list this high and this wide.
  function titleLine(high, wide) { return Math.min(0.075 * high, 0.05 * wide, 3.4); }
  // ... and what stands on that line where the titles are parts of their own
  // (row.heads 'apart'): words and boxes that begin at the top of the list, are
  // no wider than it and much lower. Its rows begin under them.
  function onTitleLine(list, part) {
    const over = list.layout, at = part.layout;
    return !!over && !!at && part.id !== list.id && (part.type === 'text' || part.type === 'box') && at.h <= 0.25 * over.h &&
      at.y <= over.y + 1.5 && at.y + at.h > over.y && at.x >= over.x - 1.5 && at.x + at.w <= over.x + over.w + 1.5;
  }
  // v24335 - the title of a fact by itself, 'Gate' or 'Departure'
  function isTitle(props) { return !!props && props.only === 'title' && GATE_FACTS.indexOf(props.shows) === -1; }
  // (a title or a date on a strip is one line too)
  const ONE_LINE = Object.freeze(['text', 'sign', 'flight-piece', 'clock']);
  function leastSide(type) { return type === 'box' ? 0.15 : ONE_LINE.indexOf(type) !== -1 ? 1.5 : 4; }
  // the parts that have a picture behind them, in any look
  function behindPictures(doc) {
    const has = function (props) { return !!props && !!props.behind && typeof props.behind === 'object' && !!props.behind.picture; };
    return (doc.modules || []).filter(function (module) {
      return has(module.props) || (doc.scenes || []).some(function (scene) { const its = scene.overrides && scene.overrides[module.id]; return !!its && has(its.props); });
    }).map(function (module) { return module.id; });
  }
  // v24315 - WHEN A PICTURE OF THE ADVERTS SHOWS (props.adTimes of an advert): a
  // campaign has its first and last day, its days of the week and its hours, at
  // the airport. A list of { src, from?, until?, days?, start?, end? }, one for a
  // picture that does not always show; a picture that is not in it always does.
  //   from, until   YYYY-MM-DD, both days included
  //   days          1 (Monday) to 7 (Sunday), some of them
  //   start, end    HH:MM; an end before the start is the next day's, and that
  //                 night belongs to the day it began
  // They are the picture's own, the same in every look, so they stand in the usual
  // look only: a look with a copy of them would go on with a campaign that ended.
  // (The server holds the same: workers/fids-proxy.js studioAdTimes;
  // tests/studio-advert-times.test.js keeps them equal.)
  const AD_TIMES_MOST = 104;   // eight pictures in the usual look and in twelve others
  const AD_HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;
  function realDay(value) {
    // (a year half typed, 0002, is none)
    if (typeof value !== 'string' || !/^2\d{3}-\d{2}-\d{2}$/.test(value)) return false;
    const at = new Date(value + 'T00:00:00Z');
    return Number.isFinite(at.getTime()) && at.toISOString().slice(0, 10) === value;
  }
  /** The times as they are kept: in order, and a picture that always shows left out. */
  function advertTimes(value) {
    const out = [];
    (Array.isArray(value) ? value : []).forEach(function (one) {
      if (!one || typeof one !== 'object' || typeof one.src !== 'string' || !one.src || out.length >= AD_TIMES_MOST || out.some(function (other) { return other.src === one.src; })) return;
      const time = { src: one.src };
      if (realDay(one.from)) time.from = one.from;
      if (realDay(one.until)) time.until = one.until;
      const days = (Array.isArray(one.days) ? one.days : []).filter(function (day, index, all) { return Number.isInteger(day) && day >= 1 && day <= 7 && all.indexOf(day) === index; }).sort();
      if (days.length && days.length < 7) time.days = days;
      if (AD_HOUR.test(one.start) && AD_HOUR.test(one.end) && one.start !== one.end) { time.start = one.start; time.end = one.end; }
      if (Object.keys(time).length > 1) out.push(time);
    });
    return out;
  }
  function minutesOf(hour) { const at = String(hour).split(':'); return Number(at[0]) * 60 + Number(at[1]); }
  /** 'on', 'off' (not this day or hour), 'later' (not begun) or 'over', for the
   *  day and the minutes at the airport ({ day: 'YYYY-MM-DD', minutes }). */
  function advertState(time, now) {
    if (!time) return 'on';
    if (!now || !realDay(now.day)) return 'off';
    const start = time.start ? minutesOf(time.start) : 0, end = time.start ? minutesOf(time.end) : 0, night = start > end;
    const day = new Date(now.day + 'T00:00:00Z');
    if (night && now.minutes < end) day.setUTCDate(day.getUTCDate() - 1);
    const at = day.toISOString().slice(0, 10);
    if (time.from && at < time.from) return 'later';
    if (time.until && at > time.until) return 'over';
    if (time.days && time.days.indexOf(day.getUTCDay() || 7) === -1) return 'off';
    if (!time.start) return 'on';
    return (night ? now.minutes >= start || now.minutes < end : now.minutes >= start && now.minutes < end) ? 'on' : 'off';
  }
  /** Two parts of a row on the same place (a hair of it is none). */
  function rowMeets(a, b) {
    return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.3 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1.5;
  }

  // When a state comes on by the flights. The first five look at all the
  // flights of the airport and are of every kind of screen; the others look
  // at the one flight of a gate screen (its moment, js/studio-flight.js
  // MOMENTS) or of a belt screen, and are never true on another kind.
  const SCENE_RULE_CONDITIONS = Object.freeze([
    { id: 'any-boarding', label: 'Any flight is boarding' },
    { id: 'any-delayed', label: 'Any flight is delayed' },
    { id: 'any-cancelled', label: 'Any flight is cancelled' },
    { id: 'no-flights', label: 'No scheduled flights' },
    { id: 'arrivals-active', label: 'Arrivals on the board' },
    { id: 'gate-none', label: 'No flight at this gate', family: 'gids' },
    { id: 'gate-waiting', label: 'The flight of this gate is not boarding yet', family: 'gids' },
    { id: 'gate-countdown', label: 'The last minutes before boarding at this gate', family: 'gids' },
    { id: 'gate-boarding', label: 'This gate is boarding', family: 'gids' },
    { id: 'gate-final', label: 'Final call at this gate', family: 'gids' },
    { id: 'gate-closed', label: 'This gate is closed', family: 'gids' },
    { id: 'gate-delayed', label: 'The flight of this gate is delayed', family: 'gids' },
    { id: 'gate-cancelled', label: 'The flight of this gate is cancelled', family: 'gids' },
    { id: 'gate-last', label: 'No other flight leaves from this gate today', family: 'gids' },
    { id: 'gate-no-boarding', label: 'The flight of this gate has no boarding time', family: 'gids' },
    { id: 'belt-bags', label: 'The flight of this belt has landed', family: 'bids' },
    { id: 'belt-none', label: 'No flight at this belt', family: 'bids' }
  ]);

  const TIME_PATTERN = /^([01]?\d|2[0-3]):[0-5]\d$/;

  function id(prefix) {
    return (prefix || 'studio') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function modulesFor(family) {
    return clone(MODULE_REGISTRY[family] || MODULE_REGISTRY.fids);
  }

  function moduleLayoutDefaults(family, type) {
    const registry = MODULE_REGISTRY[family] || [];
    const definition = registry.find(function (item) { return item.type === type; }) || blockDefinition(type);
    return clone(definition && definition.layout || FALLBACK_LAYOUT);
  }

  function clampNumber(value, minimum, maximum, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(maximum, Math.max(minimum, Math.round(number * 100) / 100));
  }

  function normalizeLayout(value, family, type) {
    const defaults = moduleLayoutDefaults(family, type);
    const source = value && typeof value === 'object' ? value : {};
    const least = leastSide(type), layout = {
      x: clampNumber(source.x, 0, 100 - least, defaults.x),
      y: clampNumber(source.y, 0, 100 - least, defaults.y),
      w: clampNumber(source.w, least, 100, defaults.w),
      h: clampNumber(source.h, least, 100, defaults.h)
    };
    layout.w = Math.min(layout.w, 100 - layout.x);
    layout.h = Math.min(layout.h, 100 - layout.y);
    return layout;
  }

  // v24308 — THINGS KEPT TOGETHER (a section). Its parts carry its mark
  // (`section`, their last key) and the design its name (`sections`, its last
  // key): both only when there is one, so a design with none is kept byte for
  // byte as it was. A part is in one section at most, and a section of one is
  // none. Nothing that draws a screen reads either: they are for whoever moves
  // the parts about. (The server holds the same: workers/fids-proxy.js
  // studioSections.)
  const SECTIONS_MOST = 20;
  const SECTION_ID = /^s[1-9]\d{0,3}$/;
  /** Drops a section of fewer than two parts, and a mark with no section. */
  function tidySections(doc) {
    const parts = doc.modules || [];
    const named = Array.isArray(doc.sections) ? doc.sections : [];
    const kept = named.filter(function (section, index) {
      return !!section && SECTION_ID.test(section.id || '') &&
        named.findIndex(function (other) { return !!other && other.id === section.id; }) === index &&
        parts.filter(function (part) { return part.section === section.id; }).length > 1;
    }).slice(0, SECTIONS_MOST).map(function (section) {
      return { id: section.id, name: String(section.name || '').trim().slice(0, 40) || 'Section ' + section.id.slice(1) };
    });
    parts.forEach(function (part) {
      if (part.section && !kept.some(function (section) { return section.id === part.section; })) delete part.section;
    });
    delete doc.sections;
    if (kept.length) doc.sections = kept;
    return doc;
  }

  // v24310 - SCREENS THAT BELONG TOGETHER (the three of a gate). Each is a
  // design of its own, on a TV of its own, and carries a small mark: the name
  // of the set, which one it is and of how many, { id, at, of }. The editor
  // alone reads it, to go from one to another; nothing that draws a screen
  // does. A mark that says no such thing is left out. (The server holds the
  // same: workers/fids-proxy.js studioSet.)
  const SET_ID = /^(?!(?:__proto__|constructor|prototype|hasOwnProperty|toString|valueOf)$)[A-Za-z0-9_-]{3,64}$/;
  const SET_MOST = 6;
  function setMark(value) {
    const mark = value && typeof value === 'object' ? value : {}, whole = function (number) { return Number.isInteger(number); };
    return typeof mark.id === 'string' && SET_ID.test(mark.id) && whole(mark.at) && whole(mark.of) && mark.of >= 2 && mark.of <= SET_MOST && mark.at >= 1 && mark.at <= mark.of ? { id: mark.id, at: mark.at, of: mark.of } : null;
  }

  function normalizeModule(value, family, index) {
    const source = value && typeof value === 'object' ? value : {};
    const type = typeof source.type === 'string' && source.type ? source.type : 'text';
    return Object.assign({
      id: typeof source.id === 'string' && source.id ? source.id : id('module'),
      type: type,
      enabled: source.enabled !== false,
      order: Number.isFinite(Number(source.order)) ? Number(source.order) : index,
      props: source.props && typeof source.props === 'object' ? clone(source.props) : {},
      layout: normalizeLayout(source.layout, family, type)
    }, SECTION_ID.test(source.section || '') ? { section: source.section } : {});
  }

  function normalizeSceneRule(value, sceneId) {
    const source = value && typeof value === 'object' ? value : null;
    if (source && source.kind === 'data' && SCENE_RULE_CONDITIONS.some(function (item) { return item.id === source.condition; })) {
      return { kind: 'data', condition: source.condition };
    }
    if (source && source.kind === 'time') {
      return {
        kind: 'time',
        from: TIME_PATTERN.test(source.from || '') ? source.from : '22:00',
        to: TIME_PATTERN.test(source.to || '') ? source.to : '05:00'
      };
    }
    if (!source) {
      if (sceneId === 'highlight') return { kind: 'data', condition: 'any-boarding' };
      if (sceneId === 'delay') return { kind: 'data', condition: 'any-delayed' };
    }
    return { kind: 'none' };
  }

  // (types: the kind of each part, by its id)
  function normalizeSceneOverrides(value, types) {
    const source = value && typeof value === 'object' ? value : {};
    const overrides = {};
    Object.keys(source).forEach(function (moduleId) {
      const entry = source[moduleId];
      if (!entry || typeof entry !== 'object') return;
      const result = {};
      if (typeof entry.enabled === 'boolean') result.enabled = entry.enabled;
      if (entry.layout && typeof entry.layout === 'object') {
        const numbers = ['x', 'y', 'w', 'h'].map(function (key) { return Number(entry.layout[key]); });
        if (numbers.every(function (number) { return Number.isFinite(number); })) {
          const least = leastSide(types && types[moduleId]);
          result.layout = {
            x: Math.min(100 - least, Math.max(0, Math.round(numbers[0] * 100) / 100)),
            y: Math.min(100 - least, Math.max(0, Math.round(numbers[1] * 100) / 100)),
            w: Math.min(100, Math.max(least, Math.round(numbers[2] * 100) / 100)),
            h: Math.min(100, Math.max(least, Math.round(numbers[3] * 100) / 100))
          };
        }
      }
      if (entry.props && typeof entry.props === 'object') { result.props = clone(entry.props); delete result.props.adTimes; if (!Object.keys(result.props).length) delete result.props; }
      if (Object.keys(result).length) overrides[moduleId] = result;
    });
    return overrides;
  }

  function normalizeFlightRow(value) {
    const source = value && typeof value === 'object' ? value : {};
    const text = function (v, cap) { return String(v == null ? '' : v).slice(0, cap || 40); };
    return {
      flight: text(source.flight, 12),
      city: text(source.city || source.destination, 40),
      gate: text(source.gate || source.belt, 6),
      time: text(source.time, 12),
      status: text(source.status || 'On time', 16)
    };
  }

  function normalizeDocumentData(value) {
    const source = value && typeof value === 'object' ? value : {};
    const flights = Array.isArray(source.flights) ? source.flights.slice(0, 40).map(normalizeFlightRow) : [];
    return { flights: flights };
  }

  function normalizeScene(value, index, types) {
    const source = value && typeof value === 'object' ? value : {};
    const sceneId = typeof source.id === 'string' && source.id ? source.id : 'scene_' + index;
    return {
      id: sceneId,
      label: typeof source.label === 'string' && source.label ? source.label : sceneId,
      priority: Number.isFinite(Number(source.priority)) ? Number(source.priority) : 50,
      rule: normalizeSceneRule(source.rule, sceneId),
      overrides: normalizeSceneOverrides(source.overrides, types)
    };
  }

  function airportStorageCode(airport) {
    const raw = airport && (airport.id || airport.iata) || DEFAULT_AIRPORT.id;
    return String(raw).toLowerCase().replace(/[^a-z0-9_-]/g, '') || DEFAULT_AIRPORT.id;
  }

  function airportStorageKey(baseKey, airport) {
    return baseKey + ':' + airportStorageCode(airport);
  }

  // v24238 — what an older Studio kept in this browser under a site of ours
  // (studio-airports.js strandedLabel: "fids" at fids.orionconnected.com)
  // moves, once, to the airport the Studio opens for, so no design is left
  // where nothing shows it. Its designs and published copies join the
  // airport's (one the airport already holds stays as it is), each marked
  // with the airport; its draft becomes the airport's when the airport has
  // none. The old keys then go, with the marks of what was sent to the
  // server or offered under that label: the airport offers the designs to be
  // saved for it, as any design made only in this browser. When the browser
  // refuses a write, nothing is removed, for another time. Returns how many
  // designs moved.
  function adoptStrandedDesigns(storage, fromCode, airport) {
    const from = String(fromCode || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!storage || !from || !airport) return 0;
    const to = airportStorageCode(airport);
    if (to === from) return 0;
    const oldKey = function (base) { return base + ':' + from; };
    const newKey = function (base) { return base + ':' + to; };
    const read = function (key) {
      try { const value = JSON.parse(storage.getItem(key) || 'null'); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; }
      catch (error) { return null; }
    };
    const stamp = function (doc) {
      if (!doc || typeof doc !== 'object') return doc;
      return Object.assign({}, doc, { airport: Object.assign({}, airport), deployment: Object.assign({}, doc.deployment, { host: airport.siteHost }) });
    };
    const docs = read(oldKey(STORAGE_KEY));
    const published = read(oldKey(PUBLISHED_KEY));
    const draft = read(oldKey(DRAFT_KEY));
    if (!docs && !published && !draft) return 0;
    let moved = 0;
    try {
      const keptDocs = read(newKey(STORAGE_KEY)) || {};
      const add = function (id, doc) {
        if (!id || id === '__proto__' || Object.prototype.hasOwnProperty.call(keptDocs, id) || !doc || typeof doc !== 'object') return;
        keptDocs[id] = stamp(doc);
        moved += 1;
      };
      Object.keys(docs || {}).forEach(function (id) { add(id, docs[id]); });
      if (draft) add(draft.id, draft);
      if (moved) storage.setItem(newKey(STORAGE_KEY), JSON.stringify(keptDocs));
      if (published) {
        const keptPublished = read(newKey(PUBLISHED_KEY)) || {};
        Object.keys(published).forEach(function (id) {
          const entry = published[id];
          if (id === '__proto__' || Object.prototype.hasOwnProperty.call(keptPublished, id) || !entry || typeof entry !== 'object') return;
          keptPublished[id] = Object.assign({}, entry, { document: stamp(entry.document) });
        });
        storage.setItem(newKey(PUBLISHED_KEY), JSON.stringify(keptPublished));
      }
      if (draft && !storage.getItem(newKey(DRAFT_KEY))) storage.setItem(newKey(DRAFT_KEY), JSON.stringify(stamp(draft)));
    } catch (error) { return 0; }
    [STORAGE_KEY, DRAFT_KEY, PUBLISHED_KEY, SYNCED_KEY, OFFERED_KEY].forEach(function (base) {
      try { storage.removeItem(oldKey(base)); } catch (error) {}
    });
    return moved;
  }

  // The one look every design has, and the three that each design was given to
  // v24278. New designs have none of the three. A saved design has its own
  // list, also an empty one; one saved with no list is read with these four,
  // as a TV reads it today.
  const USUAL_SCENE = Object.freeze({ id: 'default', label: 'Default', priority: 10 });
  const SAVED_WITHOUT_SCENES = Object.freeze([
    USUAL_SCENE,
    { id: 'highlight', label: 'Operational highlight', priority: 20 },
    { id: 'delay', label: 'Delay emphasis', priority: 30 },
    { id: 'emergency', label: 'Emergency override', priority: 100 }
  ]);

  // v24307 - a screen that staff build from empty (fromEmpty) says so in its
  // brand: whatever is put on it is in the letters of the airport, the flight
  // list too (studio-render.js canvasHTML). A design saved before has the
  // other word there, and is drawn as it was.
  const AIRPORT_LETTERS = 'Airport';
  function madeFromEmpty(documentModel) { return !!(documentModel && documentModel.brand) && documentModel.brand.fontFamily === AIRPORT_LETTERS; }

  function newDocument(options) {
    const input = options || {};
    const family = has(DISPLAY_FAMILIES, input.family) ? input.family : 'fids';
    const airport = Object.assign({}, DEFAULT_AIRPORT, input.airport || {});
    airport.id = String(airport.id || airport.iata || 'airport').toLowerCase();
    airport.iata = String(airport.iata || '').toUpperCase();
    return {
      schema: 'orion.airport-display-studio',
      schemaVersion: SCHEMA_VERSION,
      id: input.id || id('display'),
      name: input.name || 'YQM Departures · Master',
      family,
      airport,
      deployment: { siteMode: 'airport-subdomain', host: airport.siteHost, displayGroupIds: [] },
      status: 'draft',
      canvas: { width: 1920, height: 1080, safeArea: true },
      brand: { kitId: 'yqm-default', logo: '', fontFamily: input.fromEmpty ? AIRPORT_LETTERS : 'SF Pro', colors: { background: '#06101f', surface: '#0c1b2d', accent: '#fbbf24', text: '#f8fafc' } },
      languages: { enabled: LANGUAGES.map(function (language) { return language.code; }), primary: 'en', rotationSeconds: 12, fallback: 'en' },
      // the usual look, and no other until somebody makes one
      scenes: [normalizeScene(USUAL_SCENE, 0)],
      data: { flights: [] },
      modules: input.blank || input.fromEmpty ? [] : modulesFor(family).map(function (module, index) {
        return { id: id('module'), type: module.type, enabled: module.defaultEnabled !== false, order: index, props: {}, layout: normalizeLayout(module.layout, family, module.type) };
      }),
      compatibility: { legacyFallback: true, legacyTemplateId: null, minimumPlayerBuild: 'v23190' },
      updatedAt: new Date().toISOString()
    };
  }

  function normalizeDocument(value) {
    const source = value && typeof value === 'object' ? clone(value) : {};
    const base = newDocument({ id: source.id, name: source.name, family: source.family });
    const merged = Object.assign(base, source);
    merged.schema = 'orion.airport-display-studio';
    merged.schemaVersion = SCHEMA_VERSION;
    merged.family = has(DISPLAY_FAMILIES, merged.family) || isRetired(merged.family) ? merged.family : 'fids';
    merged.airport = Object.assign({}, DEFAULT_AIRPORT, source.airport || {});
    merged.airport.id = String(merged.airport.id || merged.airport.iata || 'airport').toLowerCase();
    merged.airport.iata = String(merged.airport.iata || '').toUpperCase();
    merged.deployment = Object.assign({ siteMode: 'airport-subdomain', host: merged.airport.siteHost, displayGroupIds: [] }, source.deployment || {});
    merged.canvas = Object.assign(base.canvas, source.canvas || {});
    merged.brand = Object.assign(base.brand, source.brand || {});
    merged.brand.colors = Object.assign(base.brand.colors, source.brand && source.brand.colors || {});
    merged.languages = Object.assign(base.languages, source.languages || {});
    merged.languages.enabled = (merged.languages.enabled || []).filter(function (code, index, all) {
      return LANGUAGES.some(function (language) { return language.code === code; }) && all.indexOf(code) === index;
    });
    if (!merged.languages.enabled.length) merged.languages.enabled = ['en'];
    merged.modules = (Array.isArray(source.modules) ? source.modules : base.modules).map(function (module, index) {
      return normalizeModule(module, merged.family, index);
    });
    merged.data = normalizeDocumentData(source.data);
    const types = {};
    merged.modules.forEach(function (module) { types[module.id] = module.type; });
    merged.scenes = (Array.isArray(source.scenes) ? source.scenes : Array.isArray(source.modules) ? SAVED_WITHOUT_SCENES : [USUAL_SCENE]).map(function (scene, index) { return normalizeScene(scene, index, types); });
    if (!merged.scenes.some(function (scene) { return scene.id === 'default'; })) {
      merged.scenes.unshift(normalizeScene(USUAL_SCENE, 0));
    }
    merged.compatibility = Object.assign(base.compatibility, source.compatibility || {});
    merged.updatedAt = new Date().toISOString();
    const set = setMark(merged.set);
    if (set) merged.set = set; else delete merged.set;
    return tidySections(merged);
  }

  function validateDocument(value) {
    const errors = [];
    if (!value || typeof value !== 'object') return { valid: false, errors: ['Document must be an object.'] };
    if (value.schema !== 'orion.airport-display-studio') errors.push('Unsupported Studio schema.');
    if (value.schemaVersion !== SCHEMA_VERSION) errors.push('Unsupported Studio schema version.');
    if (isRetired(value.family)) errors.push('This kind of screen cannot go on a TV.');
    else if (!has(DISPLAY_FAMILIES, value.family)) errors.push('Unknown display family.');
    if (!value.name || typeof value.name !== 'string') errors.push('Display name is required.');
    if (!value.airport || !/^[A-Z0-9]{3,4}$/.test(value.airport.iata || '')) errors.push('A valid airport code is required.');
    if (!Array.isArray(value.modules)) errors.push('Modules must be an array.');
    else value.modules.forEach(function (module, index) {
      const layout = module && module.layout;
      const numbers = layout && ['x', 'y', 'w', 'h'].every(function (key) { return Number.isFinite(Number(layout[key])); });
      if (!numbers) errors.push('Module ' + (index + 1) + ' needs a numeric layout.');
    });
    if (!value.languages || !Array.isArray(value.languages.enabled)) errors.push('Enabled languages are required.');
    return { valid: errors.length === 0, errors: errors };
  }

  return {
    SCHEMA_VERSION,
    AIRPORT_LETTERS,
    madeFromEmpty,
    STORAGE_KEY,
    DRAFT_KEY,
    PUBLISHED_KEY,
    SYNCED_KEY,
    OFFERED_KEY,
    DEFAULT_AIRPORT,
    DISPLAY_FAMILIES,
    RETIRED_FAMILIES,
    isRetired,
    familyLabel,
    LANGUAGES,
    MODULE_REGISTRY,
    CHECKIN_LOOK,
    CHECKIN_COLUMNS,
    CHECKIN_VIEWS,
    CHECKIN_HEAD_PIECES,
    CHECKIN_ARRANGE,
    checkinLook,
    checkinLookProblem,
    checkinSpot,
    checkinColumns,
    BUILDING_BLOCKS,
    OPEN_PARTS,
    HEAD_FACTS,
    headShows,
    FLIGHT_FACTS,
    realDay,
    advertTimes,
    advertState,
    ROW_FACTS,
    ROW_LISTS,
    ROW_SIGNS,
    ROW_COLOURS,
    rowColumns,
    ROW_CHOICES,
    ROW_LEAST,
    LETTERED,
    ROW_NEED,
    ROW_TITLES,
    rowSeen,
    rowLeast,
    rowAlways,
    rowOf,
    rowMeets,
    BEHIND,
    BEHIND_WORDS,
    behindLeast,
    behindOf,
    FRAME,
    frameOf,
    shadeOf,
    leastSide,
    isTitle: isTitle,
    AIRPORT_COLOURS: AIRPORT_COLOURS,
    wearsTheAirport: wearsTheAirport,
    isBand: isBand,
    titleLine,
    onTitleLine,
    readsOf: readsOf,
    BOTH,
    bothOf: bothOf,
    bothWays: bothWays,
    turnsRound: turnsRound,
    readRound: readRound,
    turnReading: turnReading,
    asUsual: asUsual,
    readsFresh: readsFresh,
    behindPictures,
    GATE_FACTS,
    PIECE_ONLY,
    FLIGHT_STEPS,
    STANDS,
    stepOf,
    ofAPart,
    pieceOnly,
    lettersMost,
    LETTERS,
    KIT,
    TOGETHER,
    togetherOf,
    fontOf,
    OLDER_LETTERS,
    fillsFull,
    saysFact,
    NO_MINUTES,
    AIRLINE_COLOUR,
    AIRLINE_BRIGHT,
    wearsTheirs: wearsTheirs,
    MOVES,
    movesOf: movesOf,
    SIGNS,
    SIGN_FACTS,
    SIGN_ROUNDS,
    SIGN_POINTS,
    signFacts: signFacts,
    signShows: signShows,
    signRound: signRound,
    INK_COLOUR,
    CARD_COLOUR,
    followsOneFlight,
    EARTH_ROUTES,
    earthRoute,
    LOGO_OWNERS,
    hasPieces,
    flightSide,
    flightFacts,
    normalizeFlightRow,
    blockDefinition,
    SCENE_RULE_CONDITIONS,
    modulesFor,
    moduleLayoutDefaults,
    normalizeLayout,
    normalizeModule,
    SECTIONS_MOST,
    SET_MOST,
    setMark,
    tidySections,
    normalizeScene,
    airportStorageKey,
    adoptStrandedDesigns,
    newDocument,
    normalizeDocument,
    validateDocument
  };
});
