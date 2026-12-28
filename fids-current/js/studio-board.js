/* THE EDITOR OF THE REAL BOARDS ──────────────────────────────────────────
   A design made on the real board (base: 'board') is the board the airport
   has today plus a list of changes. This file is the part of the Studio a
   person sees and uses for one: the board itself in a frame, its parts to
   click, and one panel with the choices of the part that is picked. The rest
   of the Studio (the start page, saving, undo, the TV window) is in
   js/studio.js, which hands its tools to editor().

   What a design may hold, and the messages between this page and the board in
   the frame, are written in js/board-design.js: this file sends nothing else.
   Staff read this page: English only, short everyday words. The words of a
   passenger come from the store (js/board-strings.js) or from a person. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioBoard = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  /* ── WHAT A DESIGN HOLDS ──────────────────────────────────────────────── */

  const FAMILIES = ['fids', 'gids', 'bids'];
  const PLACES = ['left', 'middle', 'right'];
  const SIZES = ['small', 'medium', 'large'];
  const BOXES = ['aircraft', 'media', 'map'];
  // the keys of each board, in the order a design keeps them: two designs
  // that are the same read the same, so undo and "published already" are exact
  const KEYS = {
    fids: ['langs', 'font', 'theme', 'customColors', 'rowSize', 'band', 'logo', 'floor', 'floorPics', 'floorVideo', 'floorWhen', 'hideWeather', 'hideGate', 'hideDate', 'hideTicker', 'tickerMessages', 'dayNight', 'foot', 'corners'],
    gids: ['langs', 'font', 'blocks', 'hideClock', 'bg'],
    bids: ['langs', 'font', 'customColors', 'foot', 'corners']
  };
  const INSIDE = {
    customColors: ['bg', 'rowOdd', 'rowEven', 'text', 'hdr', 'hdrText'], logo: ['url', 'size'], dayNight: ['enabled', 'day', 'night', 'dayStart', 'nightStart'],
    blocks: ['aircraft', 'media', 'map', 'order'], bg: ['mode', 'pics'], floorWhen: ['from', 'to']
  };
  const COLOUR_KEYS = { fids: ['bg', 'rowOdd', 'rowEven', 'text', 'hdrText'], bids: ['bg', 'rowOdd', 'rowEven', 'text', 'hdr', 'hdrText'] };
  const PROPS = { text: ['text', 'color', 'align'], image: ['src', 'fit'], clock: ['color', 'align', 'showDate'], box: ['fill'] };
  // the letters a place takes, in each language
  const MOST = { 1: 60, 2: 120, 3: 180, card: 160 };
  const SITE_PIC = /^\/(logos|assets|images)\/[A-Za-z0-9._~%@&+\/-]+\.(svg|png|jpe?g|webp|gif)(\?v=\d{1,12})?$/i;
  const BUCKET_PIC = /^https:\/\/pub-[a-f0-9]{32}\.r2\.dev\/(media-library|airports\/[A-Z0-9]{3,4})\/[A-Za-z0-9._-]+\.(svg|png|jpe?g|webp|gif)(\?v=\d{1,15})?$/i;

  function plain(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function isBoard(doc) { return !!doc && doc.base === 'board' && FAMILIES.indexOf(doc.family) !== -1; }
  function inOrder(value, keys) {
    const out = {};
    keys.forEach(function (key) { if (value[key] !== undefined) out[key] = value[key]; });
    return out;
  }
  function tidyChanges(family, changes) {
    const out = { v: 1 };
    const from = plain(changes) ? changes : {};
    KEYS[family].forEach(function (key) {
      if (from[key] === undefined || from[key] === null) return;
      out[key] = INSIDE[key] && plain(from[key]) ? inOrder(from[key], INSIDE[key]) : clone(from[key]);
    });
    return out;
  }
  function tidyModules(modules) {
    return (Array.isArray(modules) ? modules : []).filter(function (item) { return plain(item) && PROPS[item.type]; }).map(function (item, index) {
      const props = inOrder(plain(item.props) ? item.props : {}, PROPS[item.type]);
      // words with nothing typed are kept as such ('' comes back from the server)
      if (item.type === 'text' && !plain(props.text) && !(typeof props.text === 'string' && props.text)) props.text = {};
      Object.keys(props).forEach(function (key) { if (props[key] === '' || props[key] === null) delete props[key]; });
      return { id: String(item.id || newId()), type: item.type, enabled: item.enabled !== false, order: index, place: item.place, span: item.span === undefined ? 1 : item.span, props: props };
    });
  }
  function newId() { return 'part_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7); }

  // The design of a real board as this page keeps it: `rest` puts the fields
  // every design has in order (Schema.normalizeDocument).
  function normalize(value, rest) {
    const source = clone(value);
    const changes = source.changes, modules = source.modules;
    delete source.changes;
    delete source.base;
    source.modules = [];
    source.scenes = [];
    const doc = rest(source);
    doc.scenes = [];
    doc.base = 'board';
    doc.changes = tidyChanges(doc.family, changes);
    doc.modules = tidyModules(modules);
    return doc;
  }
  function newDocument(Schema, options) {
    return normalize(Object.assign(Schema.newDocument({ airport: options.airport, family: options.family, name: options.name, blank: true }), { base: 'board', changes: { v: 1 } }), Schema.normalizeDocument);
  }
  // what the board looks like, and nothing of where or by whom: two designs
  // with the same key have the same picture
  function lookKey(doc) { return doc.family + '|' + (doc.airport && doc.airport.iata || '') + '|' + JSON.stringify([doc.changes, doc.modules]); }
  function changed(doc) { return Object.keys(doc.changes || {}).length > 1 || (doc.modules || []).length > 0; }

  // One change, or (undefined) the usual again: the key is taken out.
  function setChange(doc, key, value) {
    const changes = Object.assign({}, doc.changes);
    if (value === undefined) delete changes[key]; else changes[key] = value;
    if (key === 'theme' && value !== 'custom' && !(changes.dayNight && (changes.dayNight.day === 'custom' || changes.dayNight.night === 'custom'))) delete changes.customColors;
    if (key === 'floor' && value !== 'pictures') delete changes.floorPics;
    if (key === 'floor' && value !== 'video') { delete changes.floorVideo; delete changes.floorWhen; }
    // a bar that is left out runs no messages (the board refuses the two together)
    if (key === 'hideTicker' && value === true) delete changes.tickerMessages;
    doc.changes = tidyChanges(doc.family, changes);
    // the strip has a height of its own only while something is on it
    if (!(doc.modules || []).length) delete doc.changes.foot;
  }

  function picture(address) { return typeof address === 'string' && address.indexOf('..') === -1 && (SITE_PIC.test(address) || BUCKET_PIC.test(address)); }
  function libraryId(address) { const hit = /\/media-library\/([A-Za-z0-9-]{1,64})\.[a-z0-9]+(\?|$)/i.exec(String(address || '')); return hit ? hit[1] : ''; }

  // how a picture starts: a photo fills its place, a logo is shown whole
  function fitFor(address) { return /\.(jpe?g|webp|avif)(\?|$)/i.test(String(address || '')) ? 'cover' : 'contain'; }

  /* Where things are on the strip --------------------------------------------- */

  function startOf(module) { return PLACES.indexOf(module.place); }
  // what stands in each place, the module `but` left out: a colour lies under
  // the rest, so a place takes one colour and one other thing
  function taken(doc, box, but) {
    const out = [null, null, null];
    (doc.modules || []).forEach(function (module) {
      if (module === but || (module.type === 'box') !== box) return;
      for (let at = startOf(module); at >= 0 && at < startOf(module) + module.span && at < 3; at += 1) out[at] = module;
    });
    return out;
  }
  function fits(doc, type, start, span, but) {
    if (start < 0 || start + span > 3) return false;
    const there = taken(doc, type === 'box', but);
    for (let at = start; at < start + span; at += 1) if (there[at]) return false;
    return true;
  }
  // the places something new may go to
  function freePlaces(doc, type) {
    if (doc.family === 'gids') return (doc.modules || []).some(function (module) { return module.type === type; }) ? [] : ['card'];
    return PLACES.filter(function (place, start) { return fits(doc, type, start, 1); });
  }
  // New words take all the free room around their place: a sentence is read from
  // afar. They go no further than a colour they begin on, or beside one: half
  // on it they would be read on two grounds.
  function roomFor(doc, type, place) {
    const start = PLACES.indexOf(place);
    if (type !== 'text' || start === -1) return { place: place, span: 1 };
    const under = taken(doc, true);
    const more = function (at) { return fits(doc, type, at, 1) && under[at] === under[start]; };
    let from = start, to = start;
    while (more(from - 1)) from -= 1;
    while (more(to + 1)) to += 1;
    return { place: PLACES[from], span: to - from + 1 };
  }
  // a width: where it would begin, as near to where it is as it can; -1 when
  // there is no room for it
  function startFor(doc, module, span) {
    const now = startOf(module);
    return [0, 1, 2].filter(function (start) { return fits(doc, module.type, start, span, module); })
      .sort(function (a, b) { return Math.abs(a - now) - Math.abs(b - now); }).concat([-1])[0];
  }
  // another place: free, or the place of one other thing as wide (they change places)
  function swapFor(doc, module, start) {
    if (start + module.span > 3) return null;
    if (fits(doc, module.type, start, module.span, module)) return { free: true };
    const there = taken(doc, module.type === 'box', module).slice(start, start + module.span).filter(function (item, index, all) { return item && all.indexOf(item) === index; });
    const other = there[0];
    return there.length === 1 && other.span === module.span && startOf(other) === start && Math.abs(start - startOf(module)) >= module.span ? { other: other } : null;
  }
  function moveTo(doc, module, start) {
    const way = swapFor(doc, module, start);
    if (!way) return false;
    if (way.other) way.other.place = module.place;
    module.place = PLACES[start];
    return true;
  }
  function mostLetters(module) { return MOST[module.place === 'card' ? 'card' : module.span] || MOST[1]; }
  function longest(text) { return plain(text) ? Object.keys(text).reduce(function (most, lang) { return Math.max(most, Array.from(String(text[lang] || '')).length); }, 0) : 0; }

  /* ── WHAT A PERSON CHOOSES FROM ───────────────────────────────────────── */

  // the looks of the settings page (settings.js THEMES), with the colours it
  // paints them in
  const LOOKS = [
    { value: 'tus-teal', label: 'Teal', paint: { bg: '#0d4d8b', rowOdd: '#1e7eb8', rowEven: '#2da4c4', text: '#ffffff', hdrText: '#ffffff' } },
    { value: 'tus-teal-deep', label: 'Deep teal', paint: { bg: '#0a5563', rowOdd: '#117c8a', rowEven: '#2da4c4', text: '#ffffff', hdrText: '#ffffff' } },
    { value: 'mist', label: 'Light', paint: { bg: '#c7d2dd', rowOdd: '#e7e3dd', rowEven: '#ddd7d0', text: '#16283c', hdrText: '#ffffff' } }
  ];
  // one more ready set, darker than the board of any airport: the black look
  // the boards have in their stylesheet. A design names only the three above,
  // so it is laid on as colours of one's own, and called by its name here.
  const DARK = { value: 'dark', label: 'Dark', paint: { bg: '#000000', rowOdd: '#050505', rowEven: '#0a0a0a', text: '#ffffff', hdrText: '#ffffff' } };
  // the belt sign has no looks of its own: sets that read well on it
  const BELT_USUAL = { bg: '#dce5ee', rowOdd: '#ffffff', rowEven: '#f4f7fa', text: '#0d2440', hdr: '#0f2e52', hdrText: '#bcd2ea' };
  const BELT_LOOKS = [
    { value: 'blue', label: 'Blue', paint: { bg: '#0d4d8b', rowOdd: '#12609e', rowEven: '#176aa8', text: '#ffffff', hdr: '#08325c', hdrText: '#ffffff' } },
    { value: 'teal', label: 'Deep teal', paint: { bg: '#0a5563', rowOdd: '#0f6472', rowEven: '#13717f', text: '#ffffff', hdr: '#073e49', hdrText: '#ffffff' } },
    { value: 'night', label: 'Night', paint: { bg: '#08111f', rowOdd: '#12223a', rowEven: '#1b2f4d', text: '#ffffff', hdr: '#050b15', hdrText: '#ffffff' } }
  ];
  const COLOUR_NAMES = {
    rowOdd: 'Rows 1, 3, 5', rowEven: 'Rows 2, 4, 6', text: 'Words in the rows', hdrText: 'Column titles', hdr: 'Behind the column titles', bg: 'Behind the rows'
  };
  const COLOUR_ORDER = ['rowOdd', 'rowEven', 'text', 'hdrText', 'hdr', 'bg'];
  // The letters, by family, and the cuts each one has: every font key of the
  // settings page is one press of a name and one of a cut.
  // v24298 - Orion Nord first: the usual face (FIDS_DEFAULT_FONT_KEY in
  // fids-core.js). AC Heritage 1965 is private: drawn on our own site only.
  const LETTERS = [
    { label: 'Orion Nord', face: 'Orion Nord Text', cuts: [['orion-nord', 'Normal', 'Orion Nord Text']] },
    { label: 'Bricolage', face: 'Bricolage Grotesque', wide: true, cuts: [['bricolage', 'Normal', 'Bricolage Grotesque'], ['bricolage-semicond', 'Narrow', 'Bricolage Grotesque SemiCond'], ['bricolage-cond', 'Narrowest', 'Bricolage Grotesque Cond']] },
    { label: 'Possibility', face: 'Possibility', cuts: [['possibility', 'Normal', 'Possibility']] },
    { label: 'AC Heritage 1965', face: 'AC Heritage 1965 Mixed', cuts: [['ac-heritage', 'Normal', 'AC Heritage 1965 Mixed']] },
    { label: 'AC Nord Display', face: 'AC Nord Display', cuts: [['ac-nord-display', 'Mixed', 'AC Nord Display'], ['ac-nord-display-regular', 'Regular', 'AC Nord Display Regular'], ['ac-nord-display-medium', 'Medium', 'AC Nord Display Medium'], ['ac-nord-display-bold', 'Bold', 'AC Nord Display Bold'], ['ac-nord-display-heavy', 'Heavy', 'AC Nord Display Heavy']] },
    { label: 'AC Nord Text', face: 'AC Nord Text', cuts: [['ac-nord-text', 'Mixed', 'AC Nord Text'], ['ac-nord-text-light', 'Light', 'AC Nord Text Light'], ['ac-nord-text-regular', 'Regular', 'AC Nord Text Regular'], ['ac-nord-text-italic', 'Slanted', 'AC Nord Text Italic'], ['ac-nord-text-medium', 'Medium', 'AC Nord Text Medium'], ['ac-nord-text-bold', 'Bold', 'AC Nord Text Bold'], ['ac-nord-text-heavy', 'Heavy', 'AC Nord Text Heavy']] },
    { label: 'Cabinet', face: 'Cabinet Grotesk', cuts: [['cabinet', 'Mixed', 'Cabinet Grotesk'], ['cabinet-light', 'Light', 'Cabinet Grotesk Light'], ['cabinet-medium', 'Medium', 'Cabinet Grotesk Medium'], ['cabinet-bold', 'Bold', 'Cabinet Grotesk Bold'], ['cabinet-extrabold', 'Bolder', 'Cabinet Grotesk Extrabold'], ['cabinet-black', 'Heaviest', 'Cabinet Grotesk Black']] }
  ];
  function lettersOf(font) {
    for (let at = 0; at < LETTERS.length; at += 1) if (LETTERS[at].cuts.some(function (cut) { return cut[0] === font; })) return LETTERS[at];
    return LETTERS[0];
  }
  // the ready messages of the bar, as the settings page names them, in its order
  const MESSAGES = [
    ['welcome-city', 'Welcome to the city'], ['winter-delays', 'Winter weather may cause delays'], ['de-icing', 'De-icing may delay departures'], ['flight-delays', 'Some flights may be delayed'],
    ['security-time', 'Allow extra time for security'], ['belongings-check', 'Check that you have your belongings'], ['thanks-patience', 'Thank you for your patience'], ['pleasant-journey', 'Have a pleasant journey']
  ];
  const SWATCHES = [['#0b2545', 'Dark blue'], ['#1668c4', 'Blue'], ['#0f7c86', 'Teal'], ['#1f7a4d', 'Green'], ['#a52a2a', 'Red'], ['#b4571b', 'Orange'], ['#5b3a8c', 'Purple'], ['#3b4656', 'Grey']];
  const INKS = [['#ffffff', 'White'], ['#f9c20b', 'Yellow'], ['#8ecae6', 'Light blue'], ['#1fa65a', 'Green'], ['#d64545', 'Red'], ['#0b2545', 'Dark blue'], ['#111111', 'Black']];
  const TYPES = [['text', 'Words'], ['image', 'Picture'], ['clock', 'Clock'], ['box', 'Colour box']];
  const NIGHT_START = { enabled: true, day: '', night: 'tus-teal-deep', dayStart: '07:00', nightStart: '19:00' };
  const SIZE_NAMES = { small: 'Small', medium: 'Medium', large: 'Large' };
  const PLACE_NAMES = { left: 'Left', middle: 'Middle', right: 'Right' };
  const BOX_NAMES = { aircraft: 'Flight details', media: 'Pictures and boarding', map: 'Map and plane' };
  // an airport whose board has a bottom of its own (fids-core.js): nothing to choose
  const OWN_FLOOR = { MCO: true };
  // the bottom of before is a map of the world; in Moncton it is the skyline of
  // the city (css/display-overrides.css, THE OLD BACKDROP)
  function oldFloor(iata) { return iata === 'YQM' ? { name: 'The city', art: 'is-skyline' } : { name: 'The map', art: 'is-map' }; }

  // The days a video at the bottom shows: MM-DD, the first and the last day
  // in, over the new year when the last comes before the first (the rule of
  // js/board-design.js within, and of the server). Written as people say them.
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function dayName(day) { const at = String(day || '').split('-').map(Number); return MONTHS[at[0] - 1] + ' ' + at[1]; }
  function daysLine(when) { return when ? 'Shows every year from ' + dayName(when.from) + ' to ' + dayName(when.to) + '.' : 'Shows every day.'; }
  // the days a person starts from: today and the 13 after it
  function firstDays(now) {
    const day = function (d) { return two(d.getMonth() + 1) + '-' + two(d.getDate()); };
    return { from: day(new Date(now)), to: day(new Date(now + 13 * 86400000)) };
  }
  // one day moved to another month or day: never past the end of its month
  function dayMoved(day, month, date) {
    const at = String(day).split('-').map(Number), m = month || at[0];
    return two(m) + '-' + two(Math.min(date || at[1], MONTH_DAYS[m - 1]));
  }

  // The parts of each board, as a person would call them, and the page of the
  // panel each one opens. A part with a `line` cannot change: it says why.
  const PARTS = {
    fids: {
      logo: { name: 'Airport logo', page: 'logo' }, band: { name: 'Top band', page: 'band' }, title: { name: 'Top band', page: 'band', as: 'band' }, clock: { name: 'Top band', page: 'band', as: 'band' },
      columns: { name: 'Column titles', page: 'colours' }, rows: { name: 'Flights', page: 'rows' }, weather: { name: 'Weather', page: 'pieces' }, messages: { name: 'Message bar', page: 'messages' },
      airline: { as: 'rows' }, flight: { as: 'rows' }, destination: { as: 'rows' }, gate: { as: 'rows' }, time: { as: 'rows' }, status: { as: 'rows' }, bottom: { name: 'Under the flights', page: 'bottom' }
    },
    gids: {
      aircraft: { name: BOX_NAMES.aircraft, page: 'boxes' }, media: { name: BOX_NAMES.media, page: 'boxes' }, map: { name: BOX_NAMES.map, page: 'boxes' }, background: { name: 'Empty gate', page: 'empty' },
      logo: { name: 'Airline logo', line: 'It is the logo of the airline.' }, band: { name: 'Top band', line: 'It has the colours of the airline.' },
      gate: { name: 'Gate number', line: 'Each TV shows its own gate.' }, clock: { name: 'Clock and date', page: 'pieces' },
      later: { name: 'Later at this gate', line: 'The next flights at this gate.', go: 'langs' }, message: { name: 'Message', line: 'It changes by itself with the flight.' }
    },
    bids: {
      rows: { name: 'Flights', page: 'colours' }, columns: { name: 'Column titles', page: 'colours' }, empty: { name: 'Flights', page: 'colours' }, pager: { name: 'Later flights', page: 'colours' },
      band: { name: 'Top band', line: 'It shows the city, the time and the weather.' }, belt: { name: 'Belt number', line: 'It comes with the flight.' }, map: { name: 'Map of the hall', page: 'corners' }
    }
  };
  // the pages of the panel, in the order of its list
  const PAGES = {
    fids: [['colours', 'Colours', 'rows'], ['letters', 'Letters', ''], ['langs', 'Languages', ''], ['rows', 'Size of the rows', 'rows'], ['band', 'Top band', 'band'], ['logo', 'Airport logo', 'logo'], ['pieces', 'Pieces', ''], ['corners', 'Corners', ''], ['bottom', 'Under the flights', 'bottom'], ['messages', 'Message bar', 'messages'], ['night', 'Night look', '']],
    gids: [['boxes', 'The boxes', ''], ['pieces', 'Pieces', ''], ['empty', 'Gate with no flight', ''], ['letters', 'Letters', ''], ['langs', 'Languages', '']],
    bids: [['colours', 'Colours', 'rows'], ['letters', 'Letters', ''], ['langs', 'Languages', ''], ['corners', 'Corners', '']]
  };
  // the keys of a page: "Back to the usual" takes them out
  const PAGE_KEYS = {
    colours: ['theme', 'customColors'], letters: ['font'], langs: ['langs'], rows: ['rowSize'], band: ['band'], logo: ['logo'], pieces: ['hideWeather', 'hideGate', 'hideDate', 'hideTicker', 'hideClock'], corners: ['corners'],
    bottom: ['floor', 'floorPics', 'floorVideo', 'floorWhen'], messages: ['tickerMessages'], night: ['dayNight'], boxes: ['blocks'], empty: ['bg']
  };
  // what a refused design had wrong (board-design.js check), in words
  const REASONS = {
    langs: 'languages', font: 'letters', theme: 'colours', customColors: 'colours', rowSize: 'size', band: 'colour', logo: 'logo', floor: 'picture', floorPics: 'pictures', floorVideo: 'video', floorWhen: 'days', hideWeather: 'choice',
    hideGate: 'choice', hideDate: 'choice', hideTicker: 'choice', hideClock: 'choice', corners: 'corners', tickerMessages: 'messages', dayNight: 'night look', foot: 'height', blocks: 'order', bg: 'background', modules: 'addition', module: 'addition'
  };
  function refusedLine(reason) {
    const key = String(reason || '').replace(/^unknown /, '').split(/[ .]/)[0];
    return 'The board cannot show that ' + (REASONS[key] || 'change') + ', so nothing was changed.';
  }

  // what the board of the airport has by itself, read from its settings
  // (fromLogo: the rows it has from its logo, where it chose so)
  function usualOf(family, iata, config, strings, fromLogo) {
    const cfg = plain(config) ? config : {};
    const look = cfg.theme === 'custom' ? null : LOOKS.filter(function (item) { return item.value === cfg.theme; })[0] || LOOKS[0];
    const own = plain(cfg.customColors) ? cfg.customColors : {};
    const paint = {};
    COLOUR_KEYS.fids.forEach(function (key) { paint[key] = look ? look.paint[key] : /^#[0-9a-f]{6}$/i.test(own[key] || '') ? own[key].toLowerCase() : LOOKS[0].paint[key]; });
    if (fromLogo) Object.assign(paint, fromLogo);
    const langs = (Array.isArray(cfg.langs) ? cfg.langs : typeof cfg.langs === 'string' ? cfg.langs.split(',') : []).filter(function (lang) { return strings.LANGS.indexOf(lang) !== -1; }).slice(0, 2);
    const list = langs.length ? langs : strings.defaultLangs(iata).slice(0, 2);
    if (strings.isFrFirst(iata)) list.sort(function (a, b) { return (b === 'fr') - (a === 'fr'); });
    const gate = plain(cfg.gateBg) ? cfg.gateBg.mode : plain(cfg.screenBg) && plain(cfg.screenBg.gids) ? cfg.screenBg.gids.mode : '';
    return {
      theme: fromLogo ? '' : cfg.theme === 'custom' ? 'custom' : look.value, paint: family === 'bids' ? BELT_USUAL : paint, listPaint: paint, langs: list, font: LETTERS.some(function (group) { return group.cuts.some(function (cut) { return cut[0] === cfg.font; }); }) ? cfg.font : 'orion-nord',
      rowSize: SIZES.indexOf(cfg.logoSize) !== -1 ? cfg.logoSize : 'small', logo: plain(cfg.logo) && typeof cfg.logo.url === 'string' ? cfg.logo.url : '', logoSize: plain(cfg.logo) && SIZES.indexOf(cfg.logo.size) !== -1 ? cfg.logo.size : 'large',
      hideWeather: cfg.hideWeather === true, floor: cfg.floor === 'classic' ? 'classic' : 'earth',
      messages: MESSAGES.map(function (item) { return item[0]; }).filter(function (id) { return Array.isArray(cfg.tickerMessages) && cfg.tickerMessages.indexOf(id) !== -1; }),
      gate: gate, sets: (Array.isArray(cfg.presets) ? cfg.presets : []).filter(function (set) { return plain(set) && plain(set.colors); })
    };
  }

  // The colour sets an airport saved, each look once and each with a name of
  // its own: one with no name is Set 1, Set 2; the second YQM is YQM 2.
  const SETS_SHOWN = 12;
  function colourSets(sets, full) {
    const seen = {}, named = {};
    const list = sets.map(function (set) { return { name: String(set.name || '').trim(), paint: full(set.colors) }; }).filter(function (set) {
      const key = JSON.stringify(set.paint);
      if (seen[key]) return false;
      if (/^Custom \d/.test(set.name)) set.name = '';
      named[set.name.toLowerCase()] = (seen[key] = 1);
      return true;
    });
    const used = {};
    const free = function (name, number, taken) { while (taken[(name + ' ' + number).toLowerCase()]) number += 1; return name + ' ' + number; };
    list.forEach(function (set) {
      if (!set.name) set.name = free('Set', 1, named);
      else if (used[set.name.toLowerCase()]) set.name = free(set.name, 2, named);
      used[set.name.toLowerCase()] = named[set.name.toLowerCase()] = 1;
    });
    return list;
  }

  // the colours of a design, all of them, as its board shows them by day
  function paintOf(doc, usual) {
    const c = doc.changes;
    const from = doc.family === 'bids' ? c.customColors || usual.paint : c.theme === 'custom' ? c.customColors : c.theme ? LOOKS.filter(function (item) { return item.value === c.theme; })[0].paint : usual.paint;
    return inOrder(from, COLOUR_KEYS[doc.family]);
  }
  // a saved set of the airport, as whole colours of this board
  function fullPaint(family, colours, under) {
    const out = {};
    COLOUR_KEYS[family].forEach(function (key) { out[key] = /^#[0-9a-f]{6}$/i.test(colours[key] || '') ? colours[key].toLowerCase() : under[key]; });
    return out;
  }
  // the colours of the flight list on the belt sign: its column titles stand
  // on the colour behind the rows, made darker
  function beltOfList(paint) {
    const dark = '#' + [1, 3, 5].map(function (at) { return Math.round(parseInt(paint.bg.slice(at, at + 2), 16) * 0.6).toString(16).padStart(2, '0'); }).join('');
    return { bg: paint.bg, rowOdd: paint.rowOdd, rowEven: paint.rowEven, text: paint.text, hdr: dark, hdrText: paint.hdrText };
  }
  // how far two colours are apart, as the boards count it (1 to 21)
  function apart(a, b) {
    const light = [a, b].map(function (hex) {
      const part = [1, 3, 5].map(function (at) { const v = parseInt(hex.slice(at, at + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
      return 0.2126 * part[0] + 0.7152 * part[1] + 0.0722 * part[2];
    }).sort(function (x, y) { return y - x; });
    return (light[0] + 0.05) / (light[1] + 0.05);
  }
  // Own colours begin as the look that is on, with each row as much darker (or
  // lighter) as its words need: a person who has chosen nothing yet is not told
  // that something had to be put right.
  function readable(paint) {
    const out = Object.assign({}, paint);
    const away = apart(paint.text, '#000000') > apart(paint.text, '#ffffff') ? 0 : 255;
    ['rowOdd', 'rowEven'].forEach(function (key) {
      for (let step = 0; step < 40 && apart(out[key], paint.text) < 4.6; step += 1) {
        out[key] = '#' + [1, 3, 5].map(function (at) { const v = parseInt(out[key].slice(at, at + 2), 16); return Math.round(v + (away - v) * 0.05).toString(16).padStart(2, '0'); }).join('');
      }
    });
    return out;
  }
  function shade(hex) { return [1, 3, 5].reduce(function (sum, at, index) { return sum + parseInt(hex.slice(at, at + 2), 16) * [0.299, 0.587, 0.114][index]; }, 0); }
  // what the board did to a choice to keep it readable, in words
  function noteWords(note, chosen) {
    if (note.why === 'contrast') {
      const way = note.shown && chosen ? shade(note.shown) > shade(chosen) ? 'lighter' : 'darker' : 'clearer';
      if (note.part === 'customColors.text') return 'The words in the rows are ' + way + ' so they can be read.';
      if (note.part === 'customColors.hdrText') return 'The column titles are ' + way + ' so they can be read.';
      return 'We made the letters ' + way + ' so they can be read.';
    }
    if (note.part === 'logo' && note.why === 'missing') return 'That logo could not be loaded. The usual logo stays.';
    if (note.part === 'logo') return 'That logo is nearly white. Nobody would see it on the band. The usual logo stays.';
    if (note.part === 'floorPics') return 'A picture could not be loaded. The others still show.';
    if (note.part === 'floorVideo') return 'The video could not be loaded. The board shows ' + (chosen || 'its usual bottom') + ' instead.';
    if (note.part === 'floorWhen') return 'Today is not one of these days. Until the first one, the boards show ' + (chosen || 'their usual bottom') + '.';
    if (note.why === 'missing') return 'This picture could not be loaded. Choose another one.';
    if (note.why === 'long') return 'These words are long, so they are small. Give them more room, or use fewer words.';
    return '';
  }

  // The picture of a design by night: the board goes by the real hour, so the
  // night look is laid on as the look itself. By day the schedule is left
  // out. The design that is kept has the schedule.
  function shownDocument(doc, night) {
    const shown = clone(doc);
    const plan = shown.changes.dayNight;
    if (!plan) return shown;
    delete shown.changes.dayNight;
    const look = night ? plan.night : plan.day;
    if (look) shown.changes.theme = look;
    if (shown.changes.theme !== 'custom') delete shown.changes.customColors;
    shown.changes = tidyChanges(shown.family, shown.changes);
    return shown;
  }

  // the part of the board under a point: the smallest one there
  function partAt(parts, x, y) {
    let best = null;
    (parts || []).forEach(function (item) {
      const r = item.rect;
      if (item.shown === false || x < r.x || y < r.y || x > r.x + r.w || y > r.y + r.h) return;
      if (!best || r.w * r.h < best.rect.w * best.rect.h) best = item;
    });
    return best;
  }

  /* ── THE EDITOR ON THE PAGE ───────────────────────────────────────────── */
  // `host` is the Studio: the open design, saving, the windows, the pictures.
  function editor(host) {
    const $ = function (selector, parent) { return (parent || document).querySelector(selector); };
    const $$ = function (selector, parent) { return Array.from((parent || document).querySelectorAll(selector)); };
    const esc = host.escape;
    const MSG = 'oc-board-design';
    const BOARD_KEYS = ['Escape', 'undo', 'redo'];      // the keys a board sends up
    const iata = host.airport.iata;
    const Strings = window.BoardStrings;
    const WAIT_MS = 12000;

    let usual = null, usualConfig = null;       // the settings of the airport
    let frame = null, frameFamily = '', ready = false, waitTimer = null, late = false;
    let parts = [], places = [], notes = [];
    let rev = 0, sent = '', docs = {}, good = '', shownAt = 0;
    let page = '', picked = '', hover = '', module = '', placing = null;
    let upright = false, night = false, empty = false, noFlight = false, arrivals = false;
    let ownOpen = false;                        // the single colours of a ready set are being changed
    let ownKept = null;                         // { id, paint }: the colours of one's own that Dark took the place of
    let library = null;
    let videos = null;                          // the videos of the library, once asked for

    function doc() { return host.document(); }
    function active() { return isBoard(doc()) && host.view() === 'simple'; }
    function facts() {
      const rows = usualConfig && host.logoRows ? host.logoRows() : null, family = doc().family;
      if (!usual || usual.family !== family || !same(usual.rows, rows)) usual = { family: family, rows: rows, facts: usualOf(family, iata, usualConfig, Strings, rows) };
      return usual.facts;
    }
    function moduleOf(id) { return doc().modules.filter(function (item) { return item.id === id; })[0] || null; }
    function langs() { return doc().changes.langs || facts().langs; }

    // the settings of the airport, once: what "the usual" is
    let asked = false;
    function askUsual() {
      if (asked) return;
      asked = true;
      host.config().then(function (config) {
        usualConfig = config;
        usual = null;
        if (active()) panel(false);
      });
    }

    /* The board in its frame ------------------------------------------------ */

    function addressOf(family) { return '../' + family + '?ap=' + encodeURIComponent(iata) + '&studio=1' + (family === 'gids' ? '&gate=1' : ''); }
    function stage() { return $('#boardStage'); }

    function build() {
      const box = stage();
      box.innerHTML = '<div class="board-view"><div class="board-frame"></div>' +
        '<div class="board-over" tabindex="-1" role="group" aria-label="The board. Click a part to change it, or pick one in the list."><i class="board-line is-hover" hidden><b></b></i><i class="board-line is-picked" hidden><b></b></i><div class="board-places"></div></div>' +
        '<div class="board-wait" role="status"></div></div><div class="board-look easy-row"></div><p class="board-close">Press Esc or click to close</p>';
      const over = $('.board-over', box);
      const at = function (event) {
        const r = over.getBoundingClientRect();
        return { x: (event.clientX - r.left) / r.width * size().w, y: (event.clientY - r.top) / r.height * size().h };
      };
      over.addEventListener('pointermove', function (event) { if (event.pointerType !== 'touch') point(at(event)); });
      over.addEventListener('pointerleave', function () { hover = ''; lines(); });
      over.addEventListener('click', function (event) {
        if (box.classList.contains('is-whole') || event.target.closest('button')) return;
        press(at(event));
      });
      $('.board-look', box).addEventListener('click', function (event) {
        const button = event.target.closest('[data-look]');
        if (button) look(button.dataset.look, button.dataset.value);
      });
      $('.board-wait', box).addEventListener('click', function (event) { if (event.target.closest('button')) open(true); });
      box.addEventListener('click', function () { if (box.closePreview) box.closePreview(); });
    }

    // one board page at a time: the one of the design that is open
    function open(again) {
      const family = doc().family;
      if (frame && frameFamily === family && !again) return;
      if (!$('.board-view', stage())) build();
      close();
      frameFamily = family;
      frame = document.createElement('iframe');
      // the board is looked at through the Studio: it takes no click and no
      // key itself. Esc, undo and redo pressed in it all the same are sent up
      // (the event `key`), so they work wherever the person clicked last
      frame.inert = true;
      frame.tabIndex = -1;
      frame.setAttribute('aria-hidden', 'true');
      frame.title = 'The board';
      $('.board-frame', stage()).appendChild(frame);
      frame.addEventListener('load', keepFocus);
      frame.src = addressOf(family);
      waiting('Opening your board…');
      waitTimer = setTimeout(function () {
        late = true;
        waiting('Your board does not open just now. Your design is safe. Check the internet, then try again.', 'Try again');
      }, WAIT_MS);
      layout();
    }
    function close() {
      clearTimeout(waitTimer);
      if (frame) frame.remove();
      frame = null; frameFamily = ''; ready = false; late = false; parts = []; places = []; notes = []; sent = ''; docs = {}; good = '';
    }
    function waiting(words, button) {
      const node = $('.board-wait', stage());
      node.hidden = !words;
      node.innerHTML = words ? '<p>' + esc(words) + '</p>' + (button ? '<button type="button" class="easy-button easy-go">' + esc(button) + '</button>' : '') : '';
    }
    // The board begins behind a loading screen of its own, which fades for a
    // second after the board is ready, and a click on it was lost. The waiting
    // line stays until that screen has gone; one that stays is taken away.
    function uncover(until) {
      let screen = null;
      try { screen = frame.contentDocument.getElementById('fidsLoader'); } catch (error) {}
      const now = screen && frame.contentWindow.getComputedStyle(screen);
      if (now && now.display !== 'none' && Number(now.opacity) > 0.004) {
        if (Date.now() < until) { waitTimer = setTimeout(function () { uncover(until); }, 60); return; }
        screen.style.setProperty('display', 'none', 'important');
      }
      waiting('');
    }
    // a page in a frame may take the keys by itself: they go back to the Studio
    function keepFocus() {
      try {
        frame.contentWindow.addEventListener('focus', function () { if (active()) $('.board-over', stage()).focus({ preventScroll: true }); });
      } catch (error) {}
    }

    function size() { return upright ? { w: 1080, h: 1920 } : { w: 1920, h: 1080 }; }
    // as big as its place is; under 1000 px it is as wide as the page
    function layout() {
      const box = stage(), view = box && $('.board-view', box);
      if (!view) return;
      const area = box.parentNode, whole = box.classList.contains('is-whole');
      const wide = window.matchMedia('(min-width:1000px)').matches;
      const stays = !wide && !whole && !upright && window.innerHeight >= 500;
      const room = whole ? { w: window.innerWidth * 0.96, h: window.innerHeight - 70 } : wide ? { w: area.clientWidth - 40, h: area.clientHeight - 112 } : { w: area.clientWidth - 24, h: window.innerHeight * (upright ? 0.62 : 0.5) };
      const real = size();
      const scale = Math.max(0.05, Math.min(room.w / real.w, room.h / real.h));
      view.style.width = Math.floor(real.w * scale) + 'px';
      view.style.height = Math.floor(real.h * scale) + 'px';
      if (frame) { frame.style.width = real.w + 'px'; frame.style.height = real.h + 'px'; frame.style.transform = 'scale(' + scale + ')'; }
      // on a narrow page the picture stays under the bar while the choices go
      // by, so every change is seen; what is above it goes out of the way
      const app = $('#studioApp'), above = $('.easy-bar').offsetHeight;
      app.style.setProperty('--board-top', stays ? above - Math.round(view.getBoundingClientRect().top - area.getBoundingClientRect().top) + 'px' : '-9999px');
      app.style.setProperty('--board-cover', (stays ? above + view.offsetHeight + 20 : above + 12) + 'px');
      lines();
    }

    function post(message) {
      if (!frame || !frame.contentWindow) return;
      frame.contentWindow.postMessage(Object.assign({ type: MSG, v: 1 }, message), location.origin);
    }
    // the whole design, every time it looks different from what the board has
    function show() {
      if (!ready) return;
      const now = doc();
      const shown = shownDocument(now, night);
      const key = JSON.stringify([shown.changes, shown.modules]);
      if (key === sent) return;
      sent = key;
      rev += 1;
      shownAt = Date.now();
      docs[rev] = JSON.stringify(now);
      post({ action: 'show', rev: rev, document: shown });
    }

    function heard(event) {
      const m = event.data;
      if (!frame || event.source !== frame.contentWindow || event.origin !== location.origin || !plain(m) || m.type !== MSG || m.v !== 1) return;
      if (m.event === 'ready') {
        // (a board says so once more when its own start has taken long)
        if (!ready) {
          clearTimeout(waitTimer);
          if (late) waiting('Opening your board…');
          uncover(Date.now() + 4000);
        }
        ready = true; late = false;
        sent = '';
        show();
        if (empty) post({ action: 'state', state: 'empty' });
        if (arrivals) post({ action: 'dir', dir: 'arr' });
      } else if (m.event === 'applied') {
        if (m.rev && docs[m.rev]) {
          good = docs[m.rev];
          Object.keys(docs).forEach(function (key) { if (Number(key) < m.rev) delete docs[key]; });
        }
        if (m.rev !== rev && rev) return;
        notes = Array.isArray(m.notes) ? m.notes : [];
        sayNotes();
      } else if (m.event === 'refused') refused(m);
      else if (m.event === 'parts') {
        parts = Array.isArray(m.parts) ? m.parts : [];
        places = Array.isArray(m.places) ? m.places : [];
        lines();
        bottomRoom();
      } else if (m.event === 'click') press({ x: Number(m.x), y: Number(m.y) });
      else if (m.event === 'key' && BOARD_KEYS.indexOf(m.key) !== -1) host.key(m.key);
    }
    // A refused design never stays: the last one the board took is back, and
    // the panel says why.
    function refused(m) {
      if (m.rev !== rev) return;
      sent = '';
      if (good) { host.goBack(JSON.parse(good)); host.toast(refusedLine(m.reason)); return; }
      // a design kept by a newer Studio: it stays as it is, and the usual
      // board is shown beside the reason
      post({ action: 'show', rev: rev, document: null });
      host.toast('This design could not be shown. You see the usual board.');
    }

    /* Lines on the picture --------------------------------------------------- */

    function meaning(name) {
      const table = PARTS[doc().family] || {};
      const item = table[name];
      if (!item) return null;
      return item.as ? Object.assign({ part: item.as }, table[item.as]) : Object.assign({ part: name }, item);
    }
    function rectOf(name) {
      if (/^module:/.test(name)) {
        const item = moduleOf(name.slice(7));
        if (!item) return null;
        const own = item.place === 'card' ? places : places.filter(function (place) { const at = PLACES.indexOf(place.place); return at >= startOf(item) && at < startOf(item) + item.span; });
        if (!own.length) return null;
        const first = own[0].rect, last = own[own.length - 1].rect;
        return { x: first.x, y: first.y, w: last.x + last.w - first.x, h: first.h };
      }
      const part = parts.filter(function (item) { return item.part === name; })[0];
      return part && part.shown !== false ? part.rect : null;
    }
    function nameOf(name) {
      if (/^module:/.test(name)) { const item = moduleOf(name.slice(7)); return item ? typeName(item.type) : ''; }
      const item = meaning(name);
      return item ? item.name : '';
    }
    function typeName(type) { return TYPES.filter(function (item) { return item[0] === type; })[0][1]; }
    function line(node, name) {
      const rect = name && ready ? rectOf(name) : null;
      node.hidden = !rect;
      if (!rect) return;
      const real = size();
      node.style.left = rect.x / real.w * 100 + '%';
      node.style.top = rect.y / real.h * 100 + '%';
      node.style.width = rect.w / real.w * 100 + '%';
      node.style.height = rect.h / real.h * 100 + '%';
      node.firstChild.textContent = nameOf(name);
      node.classList.toggle('is-low', rect.y < 70);
    }
    function lines() {
      const box = stage();
      if (!box || !$('.board-view', box) || !isBoard(doc())) return;
      const now = module ? 'module:' + module : picked;
      line($('.board-line.is-picked', box), placing ? '' : now);
      line($('.board-line.is-hover', box), placing || hover === now ? '' : hover);
      $('.board-over', box).classList.toggle('is-hand', !placing && !!hover);
      drawPlaces();
    }
    // what is under a point: something added first, then the parts of the board
    function under(at) {
      const place = places.filter(function (item) { const r = item.rect; return at.x >= r.x && at.x <= r.x + r.w && at.y >= r.y && at.y <= r.y + r.h; })[0];
      if (place && place.used) {
        const there = doc().modules.filter(function (item) {
          if (item.place === 'card') return place.place === 'card';
          const index = PLACES.indexOf(place.place);
          return index >= startOf(item) && index < startOf(item) + item.span;
        });
        // what lies on a colour first; a second click reaches the colour
        const front = there.filter(function (item) { return item.type !== 'box'; })[0];
        const back = there.filter(function (item) { return item.type === 'box'; })[0];
        const one = front && back && module === front.id ? back : front || back;
        if (one) return 'module:' + one.id;
      }
      const part = partAt(parts, at.x, at.y);
      const item = part && meaning(part.part);
      return item ? item.part : '';
    }
    function point(at) {
      const next = placing ? '' : under(at);
      if (next === hover) return;
      hover = next;
      lines();
    }
    function press(at) {
      if (!ready || placing) return;
      const name = under(at);
      if (!name) { go(''); return; }
      pick(name);
    }
    function pick(name) {
      hover = '';
      if (/^module:/.test(name)) { module = name.slice(7); picked = ''; page = 'module'; }
      else { module = ''; picked = name; const item = meaning(name); page = item.page || 'fixed'; }
      placing = null;
      turned();
    }
    function go(next, part) {
      page = next; module = ''; placing = null; hover = '';
      const entry = (PAGES[doc().family] || []).filter(function (item) { return item[0] === next; })[0];
      picked = part !== undefined ? part : entry ? entry[2] : '';
      turned();
    }
    // the page of the panel is another one: what the picture shows goes with it
    function turned() {
      const wasNight = night;
      night = page === 'night' && !!doc().changes.dayNight;
      if (page !== 'colours') ownOpen = false;
      // the boxes are those of a gate with a flight: an empty one shows nothing of them
      if (page === 'boxes') noFlight = false;
      const gone = page === 'empty' || noFlight;
      if (doc().family === 'gids' && gone !== empty) { empty = gone; post({ action: 'state', state: empty ? 'empty' : 'flight' }); }
      if (night !== wasNight) show();
      panel(true);
      lines();
      bar();
      $('#easyPanel').scrollTop = 0;
      const head = $('#easyPanel h2');
      if (head && window.matchMedia('(max-width:999px)').matches) head.scrollIntoView({ block: 'nearest' });
    }

    /* Under the picture: other ways to look at it, none of them kept ---------- */

    function bar() {
      const box = stage() && $('.board-look', stage());
      if (!box || !isBoard(doc())) return;
      const row = function (name, items, now) {
        return '<div class="easy-choices" role="group">' + items.map(function (item) { return '<button type="button" data-look="' + name + '" data-value="' + item[0] + '" aria-pressed="' + (item[0] === now) + '">' + item[1] + '</button>'; }).join('') + '</div>';
      };
      const family = doc().family;
      // said in front: these buttons change the picture here, and no TV
      box.innerHTML = '<span class="easy-line">Only to look:</span>' + row('shape', [['wide', 'Wide TV'], ['upright', 'Upright TV']], upright ? 'upright' : 'wide') +
        (page === 'night' && doc().changes.dayNight ? row('hour', [['day', 'By day'], ['night', 'By night']], night ? 'night' : 'day') :
          family === 'fids' ? row('list', [['dep', 'Departures'], ['arr', 'Arrivals']], arrivals ? 'arr' : 'dep') :
            family === 'gids' ? row('gate', [['flight', 'With a flight'], ['empty', 'No flight']], empty ? 'empty' : 'flight') : '');
    }
    function look(what, value) {
      // a board lays itself out for the TV it starts on: another shape is the board opened anew
      if (what === 'shape' && upright !== (value === 'upright')) { upright = value === 'upright'; hover = ''; open(true); }
      if (what === 'hour') { night = value === 'night'; show(); }
      if (what === 'list') { arrivals = value === 'arr'; post({ action: 'dir', dir: value }); }
      if (what === 'gate') {
        noFlight = empty = value === 'empty';
        post({ action: 'state', state: value });
        if (!empty && page === 'empty') go('');
      }
      bar();
      const again = $('.board-look [data-look="' + what + '"][data-value="' + value + '"]', stage());
      if (again) again.focus({ preventScroll: true });
    }

    /* Changing --------------------------------------------------------------- */

    // after every change: the board, the panel, then it is kept
    function done(message) {
      show(); panel(true); lines(); bar(); host.keep(message);
    }
    // a choice that is the usual one is the usual: its key goes out
    function choose(key, value, usualValue) {
      setChange(doc(), key, value === undefined || usualValue !== undefined && usualConfig && same(value, usualValue) ? undefined : value);
      done();
    }
    function backToUsual() {
      if (page === 'module') return;
      (PAGE_KEYS[page] || []).forEach(function (key) { setChange(doc(), key, undefined); });
      if (page === 'night') night = false;
      done();
    }
    function changedPage(name) { return (PAGE_KEYS[name] || []).some(function (key) { return doc().changes[key] !== undefined; }); }

    function setColours(paint) {
      const changes = Object.assign({}, doc().changes, { customColors: inOrder(paint, COLOUR_KEYS[doc().family]) });
      if (doc().family === 'fids') changes.theme = 'custom';
      doc().changes = tidyChanges(doc().family, changes);
    }

    /* Adding ------------------------------------------------------------------ */

    function newWords() {
      const list = doc().family === 'gids' ? ['greetBoard'] : ['tickerPickWelcome', 'greetBoard'];
      return list.map(function (key) { return host.readyWords(key); }).filter(Boolean)[0] || {};
    }
    function add(type) {
      const free = freePlaces(doc(), type);
      if (!free.length) return;
      const start = function (props) {
        // one place for it: it goes there. More than one: they light up, unless
        // it would come out the same whichever is picked.
        const room = roomFor(doc(), type, free[0]);
        if (free.every(function (where) { return same(roomFor(doc(), type, where), room); })) { place(type, props, free[0]); return; }
        placing = { type: type, props: props };
        page = 'placing'; module = ''; picked = ''; hover = '';
        turned();
        const first = $('.board-places button', stage());
        if (first && window.matchMedia('(hover:hover)').matches) first.focus({ preventScroll: true });
      };
      if (type === 'image') { host.pickPicture(function (src) { start({ src: src, fit: fitFor(src) }); }, picture); return; }
      if (type === 'text') { start({ text: newWords(), align: 'center' }); return; }
      start(type === 'clock' ? { align: 'center', showDate: true } : { fill: '#1668c4' });
    }
    function place(type, props, where) {
      const room = roomFor(doc(), type, where);
      const made = { id: newId(), type: type, enabled: true, order: doc().modules.length, place: room.place, span: room.span, props: props };
      doc().modules = tidyModules(doc().modules.concat([made]));
      placing = null; picked = ''; module = made.id; page = 'module';
      turned();
      done();
    }
    function drawPlaces() {
      const box = $('.board-places', stage());
      const key = placing ? placing.type + JSON.stringify(places) + upright : '';
      if (box.dataset.key === key) return;
      box.dataset.key = key;
      if (!placing) { box.innerHTML = ''; return; }
      const free = freePlaces(doc(), placing.type);
      const real = size();
      // the names are the Studio's own; of what the board says only the numbers are used
      box.innerHTML = free.map(function (name) {
        const item = places.find(function (each) { return each.place === name; });
        if (!item) return '';
        const r = item.rect;
        return '<button type="button" data-place="' + name + '" style="left:' + r.x / real.w * 100 + '%;top:' + r.y / real.h * 100 + '%;width:' + r.w / real.w * 100 + '%;height:' + r.h / real.h * 100 + '%"><span>' + PLACE_NAMES[name] + '</span></button>';
      }).join('');
      $$('button', box).forEach(function (button) { button.addEventListener('click', function () { if (placing) place(placing.type, placing.props, button.dataset.place); }); });
    }
    function takeOut(id) {
      doc().modules = tidyModules(doc().modules.filter(function (item) { return item.id !== id; }));
      if (!doc().modules.length) setChange(doc(), 'foot', undefined);
      module = ''; page = ''; picked = '';
      turned();
      done('Taken out. Undo brings it back.');
    }

    /* The panel --------------------------------------------------------------- */

    function head(title) { return '<button type="button" class="easy-link board-up" data-go="">← All parts</button><h2>' + esc(title) + '</h2>'; }
    // a page with "The usual" among its choices has no button for it as well
    function usualButton(name) { return '<div class="easy-part-foot"><button type="button" class="easy-button" data-usual="' + name + '"' + (changedPage(name) ? '' : ' disabled') + '>Back to the usual</button></div>'; }
    function noteSpot(part) { return '<p class="board-note" data-note="' + esc(part) + '" role="status" hidden></p>'; }
    function choices(act, items, now) {
      return '<div class="easy-choices" role="group">' + items.map(function (item) {
        return '<button type="button" data-act="' + act + '" data-value="' + esc(item[0]) + '" aria-pressed="' + (item[0] === now) + '"' + (item[2] ? ' disabled title="' + esc(item[2]) + '"' : '') + '>' + esc(item[1]) + '</button>';
      }).join('') + '</div>';
    }
    // a piece of the board on or off, in one line: the switch of the check-in
    // screens (studio.js onOff, studio.css .easy-onoff), pressed as the rest here
    function onOff(key, label, on) {
      return '<button type="button" class="easy-onoff" role="switch" data-act="piece" data-value="' + esc(key) + '" aria-checked="' + !!on + '"><i></i><span>' + esc(label) + '</span></button>';
    }
    // one choice with its name beside it: a panel that shows everything at once
    function row(name, html) { return '<div class="board-row"><span>' + name + '</span>' + html + '</div>'; }
    // how the lines stand, as every writing program draws it
    function aligns(now) {
      return '<div class="easy-choices board-aligns" role="group">' + [['left', 'To the left'], ['center', 'In the middle'], ['right', 'To the right']].map(function (item) {
        return '<button type="button" data-act="align" data-value="' + item[0] + '" aria-pressed="' + (item[0] === now) + '" aria-label="' + item[1] + '" title="' + item[1] + '"><span class="is-' + item[0] + '" aria-hidden="true"><i></i><i></i><i></i></span></button>';
      }).join('') + '</div>';
    }
    // a small drawing of the flights in a set of colours
    function paintPicture(p) {
      const row = function (ground) { return '<i style="background:' + ground + '"><b style="background:' + p.text + '"></b><b style="background:' + p.text + '"></b></i>'; };
      return '<span class="board-paint" style="background:' + p.bg + '">' + [p.rowOdd, p.rowEven, p.rowOdd].map(row).join('') + '</span>';
    }
    function tile(act, value, picture, name, on) {
      return '<button type="button" class="board-tile" data-act="' + act + '" data-value="' + esc(value) + '" aria-pressed="' + !!on + '">' + picture + '<span>' + esc(name) + '</span></button>';
    }
    function swatches(act, list, now, usualTile) {
      return '<div class="easy-swatches" role="group">' + (usualTile ? '<button type="button" class="easy-swatch board-auto" data-act="' + act + '" data-value="" title="The usual colour" aria-label="The usual colour" aria-pressed="' + !now + '">Aa</button>' : '') + list.map(function (item) {
        return '<button type="button" class="easy-swatch" data-act="' + act + '" data-value="' + item[0] + '" style="background:' + item[0] + '" title="' + esc(item[1]) + '" aria-label="' + esc(item[1]) + '" aria-pressed="' + (item[0] === now) + '"></button>';
      }).join('') + '<label class="easy-swatch easy-any' + (now && !list.some(function (item) { return item[0] === now; }) ? ' is-on' : '') + '" title="Any colour"><input type="color" data-colour="' + act + '" aria-label="Any colour" value="' + (now || list[0][0]) + '"></label></div>';
    }

    // what a page of the list is now, in one or two words
    function state(name) {
      const c = doc().changes, u = facts();
      if (name === 'colours') return doc().family === 'bids' ? c.customColors ? beltLook(c.customColors) : 'The usual' : c.theme === 'custom' ? ownName(c.customColors) : c.theme ? lookName(c.theme) : 'The usual';
      if (name === 'letters') return c.font ? lettersOf(c.font).label : 'The usual';
      if (name === 'langs') return langs().map(function (lang) { return host.language(lang).label; }).join(', ');
      if (name === 'rows') return c.rowSize ? SIZE_NAMES[c.rowSize] : 'The usual';
      if (name === 'band') return c.band ? 'My own colour' : 'The usual';
      if (name === 'logo') return c.logo ? c.logo.url ? 'Another logo' : SIZE_NAMES[c.logo.size] : 'The usual';
      if (name === 'pieces') { const n = PAGE_KEYS.pieces.filter(function (key) { return key === 'hideWeather' ? doc().family === 'fids' && weatherHidden() : c[key] === true; }).length; return n ? n + ' left out' : 'All shown'; }
      if (name === 'corners') return c.corners === 'square' ? 'Square' : 'The usual';
      if (name === 'bottom') return { earth: 'The Earth', classic: oldFloor(iata).name, pictures: 'My pictures', video: 'A video' }[c.floor || u.floor] + (c.floorWhen ? ', ' + dayName(c.floorWhen.from) + ' to ' + dayName(c.floorWhen.to) : '');
      if (name === 'messages' && c.hideTicker) return 'Left out';
      if (name === 'messages') { const n = (c.tickerMessages || u.messages).length; return n ? n + (n === 1 ? ' message more' : ' messages more') : 'The usual'; }
      if (name === 'night') return c.dayNight ? 'From ' + hourName(c.dayNight.nightStart) : 'The usual';
      if (name === 'boxes') {
        const b = blocksNow(), there = function (key) { return key !== 'map' || b.map; };
        return !same(b.order.filter(there), BOXES.filter(there)) ? 'Another order' : b.map ? 'The usual' : 'No map';
      }
      if (name === 'empty') return c.bg ? { photo: 'City photos', airline: 'Airline scenes', custom: 'My pictures' }[c.bg.mode] : 'The usual';
      return '';
    }
    // the weather of the list as the board shows it: the design, else the airport
    function weatherHidden() { return doc().changes.hideWeather === undefined ? facts().hideWeather : doc().changes.hideWeather; }
    // as the clock field beside it writes it, in the way of this computer
    function hourName(time) { const at = time.split(':'); return new Date(2000, 0, 1, Number(at[0]), Number(at[1])).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
    function lookName(value) { const hit = LOOKS.filter(function (item) { return item.value === value; })[0]; return hit ? hit.label : value === 'custom' ? 'My own' : 'The usual'; }
    // Dark is kept as colours of one's own, and a board has one set of them: the
    // ones that stood there when Dark was pressed come back after it
    function keptOwn() { return ownKept && ownKept.id === doc().id ? ownKept.paint : null; }
    function isDark(paint) { return !!paint && same(inOrder(paint, COLOUR_KEYS.fids), DARK.paint); }
    function ownName(paint) { return isDark(paint) ? DARK.label : 'My own'; }
    function beltLook(paint) { const hit = BELT_LOOKS.concat([{ label: 'As the flight list', paint: beltOfList(facts().listPaint) }]).filter(function (item) { return same(inOrder(item.paint, COLOUR_KEYS.bids), paint); })[0]; return hit ? hit.label : 'My own'; }
    function pagesHere() { return PAGES[doc().family].filter(function (item) { return item[0] !== 'bottom' || !OWN_FLOOR[iata]; }); }

    function homePage() {
      const now = doc();
      const gate = now.family === 'gids';
      const full = !gate && !freePlaces(now, 'clock').length && now.modules.some(function (item) { return item.type === 'text' && item.span > 1; });
      const added = now.modules.map(function (item) {
        const words = item.type === 'text' ? host.wordIn(item.props.text, langs()[0]) : '';
        return '<button type="button" data-module="' + esc(item.id) + '"><strong>' + esc(typeName(item.type)) + '</strong><span>' + esc(words || (gate ? 'In the middle' : item.span === 3 ? 'Whole strip' : PLACE_NAMES[item.place])) + '</span></button>';
      }).join('');
      return '<p class="easy-lead">Click on the picture, or pick here.</p><div class="board-list">' + pagesHere().map(function (item) {
        return '<button type="button" data-go="' + item[0] + '"' + (changedPage(item[0]) ? ' class="is-changed"' : '') + '><strong>' + esc(item[1]) + '</strong><span>' + esc(state(item[0])) + '</span></button>';
      }).join('') + added + '</div><h3>Add</h3><div class="easy-add">' + TYPES.map(function (item) {
        return '<button type="button" class="easy-button" data-add="' + item[0] + '"' + (freePlaces(now, item[0]).length ? '' : ' disabled title="There is no free place for it"') + '>' + (item[0] === 'text' ? 'Add words' : item[1]) + '</button>';
      }).join('') + '</div>' + (full ? '<p class="easy-line board-full">Your words take all the room. Make them narrower first.</p>' : '') +
        (changed(now) ? '<div class="easy-part-foot"><button type="button" class="easy-button" data-all-usual>Put everything back to the usual</button></div>' : '');
    }

    // the usual belt turns by the hour, and the picture shows ten past ten
    function beltHours() { return doc().family === 'bids' && !doc().changes.customColors ? '<p class="easy-line">The usual is light by day and dark by night.</p>' : ''; }
    function coloursPart() {
      const c = doc().changes, u = facts(), belt = doc().family === 'bids', dark = !belt && c.theme === 'custom' && !ownOpen && isDark(c.customColors);
      const tiles = belt ? [tile('belt', '', paintPicture(u.paint), 'The usual', !c.customColors)].concat([{ value: 'list', label: 'As the flight list', paint: beltOfList(u.listPaint) }].concat(BELT_LOOKS).map(function (item) {
        return tile('belt', item.value, paintPicture(item.paint), item.label, !ownOpen && !!c.customColors && same(inOrder(item.paint, COLOUR_KEYS.bids), c.customColors));
      })) : [tile('look', '', paintPicture(u.paint), 'The usual', !c.theme)].concat(LOOKS.filter(function (item) { return item.value !== u.theme; }).map(function (item) {
        return tile('look', item.value, paintPicture(item.paint), item.label, c.theme === item.value);
      })).concat(isDark(u.paint) ? [] : [tile('look', DARK.value, paintPicture(DARK.paint), DARK.label, dark)]);
      const own = belt ? !!c.customColors && (ownOpen || beltLook(c.customColors) === 'My own') : c.theme === 'custom' && !dark;
      return '<div class="board-tiles">' + tiles.join('') + tile('own', '', paintPicture(own ? c.customColors : paintOf(doc(), u)).replace('class="board-paint"', 'class="board-paint is-own"'), 'My own colours', own) + '</div>' +
        (own ? '<div class="board-colours">' + COLOUR_ORDER.filter(function (key) { return c.customColors[key]; }).map(function (key) {
          return '<label><span>' + COLOUR_NAMES[key] + '</span><input type="color" data-colour="part" data-key="' + key + '" value="' + c.customColors[key] + '"></label>';
        }).join('') + '</div>' + noteSpot('customColors.text') + noteSpot('customColors.hdrText') + (u.sets.length ? '<div class="easy-row"><button type="button" class="easy-button" data-act="sets">Colour sets saved for ' + esc(iata) + '</button></div>' : '') : '');
    }

    // the box in the middle takes a picture: its button stands first, or the way
    // to the picture that is there
    function putHere() {
      if (picked !== 'media') return '';
      const there = doc().modules.filter(function (item) { return item.type === 'image'; })[0];
      return '<div class="easy-row board-first">' + (there ? '<button type="button" class="easy-button" data-module="' + esc(there.id) + '">Change the picture here</button>' : '<button type="button" class="easy-button easy-go" data-add="image">Put a picture here</button>') + '</div>';
    }
    // the bar runs ready messages only: a sentence of one's own stands above it,
    // and the button goes there (to the words themselves, once there are some)
    function ownWords() {
      const there = doc().modules.filter(function (item) { return item.type === 'text'; })[0], free = freePlaces(doc(), 'text').length;
      return '<div class="board-more"><p class="easy-line">' + (free || there ? 'Another sentence? It goes above this bar.' : 'There is no free place for your own words.') + '</p><button type="button" class="easy-button"' + (there ? ' data-module="' + esc(there.id) + '"' : ' data-add="text"' + (free ? '' : ' disabled')) + '>Your own words</button></div>';
    }

    const pageHtml = {
      '': homePage,
      colours: function () { return head('Colours') + coloursPart() + beltHours(); },
      rows: function () {
        const now = doc().changes.rowSize || facts().rowSize;
        return head('Flights') + '<h3>Size of the rows</h3><div class="board-tiles is-three">' + SIZES.map(function (key) {
          return tile('rowSize', key, '<span class="board-rows is-' + key + '"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>', SIZE_NAMES[key], key === now);
        }).join('') + '</div>' + usualButton('rows') + '<h3>Also for the flights</h3><div class="board-list">' + ['colours', 'letters', 'langs', 'night'].map(function (name) {
          const item = PAGES.fids.filter(function (entry) { return entry[0] === name; })[0];
          return '<button type="button" data-go="' + name + '"' + (changedPage(name) ? ' class="is-changed"' : '') + '><strong>' + item[1] + '</strong><span>' + esc(state(name)) + '</span></button>';
        }).join('') + '</div>';
      },
      letters: function () {
        const font = doc().changes.font || facts().font, group = lettersOf(font);
        return head('Letters') + '<div class="board-letters">' + LETTERS.map(function (item) {
          return '<button type="button" data-act="font" data-value="' + item.cuts[0][0] + '" aria-pressed="' + (item === group) + '" style="font-family:\'' + item.face + '\',sans-serif">' + item.label + '</button>';
        }).join('') + '</div>' + (group.cuts.length > 1 ? '<h3>' + (group.wide ? 'How wide' : 'How heavy') + '</h3><div class="board-cuts">' + group.cuts.map(function (cut) {
          return '<button type="button" data-act="font" data-value="' + cut[0] + '" aria-pressed="' + (cut[0] === font) + '" style="font-family:\'' + cut[2] + '\',sans-serif">' + cut[1] + '</button>';
        }).join('') + '</div>' : '') + usualButton('letters');
      },
      langs: function () {
        const now = langs(), first = Strings.isFrFirst(iata);
        const list = function (act, value, none, locked) {
          return '<select data-pick="' + act + '"' + (locked ? ' disabled' : '') + '>' + (none ? '<option value="">No second language</option>' : '') + Strings.LANGS.map(function (lang) {
            return '<option value="' + lang + '"' + (lang === value ? ' selected' : '') + '>' + esc(host.language(lang).label) + '</option>';
          }).join('') + '</select>';
        };
        return head('Languages') + '<label class="easy-field"><span>First language</span>' + list('lang1', now[0], false, first) + '</label>' + (first ? '<p class="easy-line">In Quebec, French comes first.</p><br>' : '') +
          '<label class="easy-field"><span>Second language</span>' + list('lang2', now[1] || '', true) + '</label>' + usualButton('langs');
      },
      band: function () {
        const own = facts().listPaint.bg;
        const list = SWATCHES.some(function (item) { return item[0] === own; }) ? SWATCHES : [[own, 'A colour of ' + iata]].concat(SWATCHES.slice(0, -1));
        return head('Top band') + '<h3>Colour</h3>' + swatches('band', list, doc().changes.band || '') + '<p class="easy-line">The middle stays light, so the logo can be seen.</p>' + usualButton('band') +
          '<h3>Also in the band</h3><div class="board-list"><button type="button" data-go="logo"' + (changedPage('logo') ? ' class="is-changed"' : '') + '><strong>Airport logo</strong><span>' + esc(state('logo')) + '</span></button></div>';
      },
      logo: function () {
        const now = doc().changes.logo || {}, src = now.url || facts().logo;
        return head('Airport logo') + (src ? '<p class="board-logo"><img src="' + esc(src) + '" alt=""></p>' : '') + noteSpot('logo') + '<div class="easy-row"><button type="button" class="easy-button" data-act="logo-pick">Choose another logo</button></div>' +
          '<h3>Size</h3>' + choices('logoSize', SIZES.map(function (key) { return [key, SIZE_NAMES[key]]; }), now.size || facts().logoSize) + usualButton('logo');
      },
      pieces: function () {
        const c = doc().changes;
        if (doc().family === 'gids') {
          return head('Pieces') + '<h3>Show</h3>' + onOff('hideClock', 'Clock and date', !c.hideClock) + '<p class="easy-line easy-under">The airport code beside the clock goes with it. The gate, the flight, its times and status always stay.</p>' + usualButton('pieces') +
            '<h3>Map and plane</h3><div class="board-list"><button type="button" data-go="boxes"' + (changedPage('boxes') ? ' class="is-changed"' : '') + '><strong>The boxes</strong><span>' + esc(state('boxes')) + '</span></button></div>';
        }
        return head('Pieces') + '<h3>Show</h3>' + onOff('hideWeather', 'Weather', !weatherHidden()) + onOff('hideGate', 'Gate', !c.hideGate) + onOff('hideDate', 'Date', !c.hideDate) + onOff('hideTicker', 'Message bar', !c.hideTicker) +
          '<p class="easy-line easy-under">The airline, flight, city, time and status always stay.</p>' +
          (c.hideGate ? '<p class="easy-line">Arrivals keep the belt column. Gate changes then show only on the gate screens.</p>' : '') + usualButton('pieces');
      },
      corners: function () {
        return head('Corners') + choices('corners', [['round', 'Rounded'], ['square', 'Square']], doc().changes.corners === 'square' ? 'square' : 'round') + usualButton('corners');
      },
      bottom: function () {
        const c = doc().changes, now = c.floor || facts().floor;
        return head('Under the flights') + '<div class="board-tiles">' + tile('floor', 'earth', '<span class="board-floor is-earth"></span>', 'The Earth', now === 'earth') + tile('floor', 'classic', '<span class="board-floor ' + oldFloor(iata).art + '"></span>', oldFloor(iata).name, now === 'classic') +
          tile('floor', 'pictures', '<span class="board-floor is-pictures">' + (c.floorPics ? libraryPicture(c.floorPics[0]) : '') + '</span>', 'My pictures', now === 'pictures') +
          tile('floor', 'video', '<span class="board-floor is-video"></span>', 'A video', now === 'video') + '</div>' +
          (c.floor === 'pictures' ? pictureList(c.floorPics) : '') + (c.floor === 'video' ? videoPart(c) : '') + noteSpot('floorPics') + noteSpot('floorVideo') + noteSpot('floorWhen') +
          '<p class="board-note is-calm" data-room hidden>The flights fill the board now. This shows when there are fewer.</p>' + usualButton('bottom');
      },
      messages: function () {
        // a bar that is left out has nothing to choose: the way back to it
        if (doc().changes.hideTicker) {
          return head('Message bar') + '<p class="easy-line">The message bar is left out.</p><br><div class="board-list"><button type="button" data-go="pieces"' + (changedPage('pieces') ? ' class="is-changed"' : '') + '><strong>Pieces</strong><span>' + esc(state('pieces')) + '</span></button></div>';
        }
        const on = doc().changes.tickerMessages || facts().messages;
        return head('Message bar') + '<p class="easy-line">These run before the usual lines.</p><br><div class="board-ticks">' + MESSAGES.map(function (item) {
          return '<button type="button" data-act="message" data-value="' + item[0] + '" aria-pressed="' + (on.indexOf(item[0]) !== -1) + '"><i aria-hidden="true"></i><span>' + esc(item[1]) + '</span></button>';
        }).join('') + '</div>' + ownWords() + usualButton('messages');
      },
      night: function () {
        const plan = doc().changes.dayNight, own = doc().changes.customColors;
        return head('Night look') + '<p class="easy-line">Other colours when it is dark outside.</p><br>' + choices('night', [['off', 'The usual'], ['on', 'Other colours']], plan ? 'on' : 'off') +
          (plan ? '<h3>At night</h3><div class="board-tiles">' + LOOKS.map(function (item) { return tile('nightLook', item.value, paintPicture(item.paint), item.label, plan.night === item.value); }).join('') + (own ? tile('nightLook', 'custom', paintPicture(own), isDark(own) ? DARK.label : 'My own colours', plan.night === 'custom') : '') + '</div>' +
            '<div class="easy-two"><label class="easy-field"><span>Night begins</span><input type="time" data-pick="nightStart" value="' + plan.nightStart + '"></label><label class="easy-field"><span>Day begins</span><input type="time" data-pick="dayStart" value="' + plan.dayStart + '"></label></div>' : '');
      },
      boxes: function () {
        const now = blocksNow(), shown = now.order.filter(function (key) { return key !== 'map' || now.map; });
        const at = ['Left', 'Middle', 'Right'];
        return head('The boxes') + putHere() + '<div class="board-boxes">' + shown.map(function (key, index) {
          return '<div' + (picked === key ? ' class="is-on"' : '') + '><button type="button" data-box="' + key + '"><small>' + at[shown.length === 2 && index === 1 ? 2 : index] + '</small><strong>' + BOX_NAMES[key] + '</strong></button><button type="button" class="easy-button" data-act="left" data-value="' + key + '" aria-label="Move ' + BOX_NAMES[key] + ' to the left"' + (index ? '' : ' disabled') + '>←</button><button type="button" class="easy-button" data-act="right" data-value="' + key + '" aria-label="Move ' + BOX_NAMES[key] + ' to the right"' + (index < shown.length - 1 ? '' : ' disabled') + '>→</button></div>';
        }).join('') + '</div><h3>Map and plane</h3>' + choices('map', [['show', 'Show it'], ['hide', 'Leave it out']], now.map ? 'show' : 'hide') + usualButton('boxes');
      },
      empty: function () {
        const bg = doc().changes.bg || null;
        return head('Gate with no flight') + '<p class="easy-line">Passengers see this when the gate has no flight.</p><br><div class="board-tiles">' + tile('bg', '', '<span class="board-floor is-usual"></span>', 'The usual', !bg) + tile('bg', 'photo', '<span class="board-floor is-city"></span>', 'City photos', !!bg && bg.mode === 'photo') +
          tile('bg', 'airline', '<span class="board-floor is-airline"></span>', 'Airline scenes', !!bg && bg.mode === 'airline') + tile('bg', 'custom', '<span class="board-floor is-pictures">' + (bg && bg.pics ? libraryPicture(bg.pics[0]) : '') + '</span>', 'My pictures', !!bg && bg.mode === 'custom') + '</div>' +
          (bg && bg.mode === 'custom' ? pictureList(bg.pics) : '');
      },
      fixed: function () {
        const item = meaning(picked) || { name: 'This part', line: 'This part cannot change.' };
        return head(item.name) + '<p class="easy-line">' + esc(item.line) + '</p>' + (item.go ? '<br><div class="board-list"><button type="button" data-go="' + item.go + '"><strong>' + PAGES[doc().family].filter(function (entry) { return entry[0] === item.go; })[0][1] + '</strong><span>' + esc(state(item.go)) + '</span></button></div>' : '');
      },
      placing: function () {
        const free = freePlaces(doc(), placing.type);
        return '<h2>Where do you want it?</h2><p class="easy-lead">Click a lit place on the picture.</p><br><div class="easy-choices">' + PLACES.map(function (name) {
          return '<button type="button" data-place-here="' + name + '"' + (free.indexOf(name) === -1 ? ' disabled' : '') + '>' + PLACE_NAMES[name] + '</button>';
        }).join('') + '</div><div class="easy-part-foot"><button type="button" class="easy-button" data-go="">Cancel</button></div>';
      },
      module: modulePage
    };

    function widths(now) {
      const long = now.type === 'text' ? longest(now.props.text) : 0;
      return choices('span', [['1', 'One third'], ['2', 'Two thirds'], ['3', 'All of it']].map(function (item) {
        const span = Number(item[0]);
        return item.concat([startFor(doc(), now, span) === -1 ? 'Other things are in the way' : long > MOST[span] ? 'The words are too long for it' : '']);
      }), String(now.span));
    }
    function modulePage() {
      const now = moduleOf(module);
      if (!now) { page = ''; module = ''; return homePage(); }
      const p = now.props, gate = now.place === 'card', most = mostLetters(now);
      let html = head(typeName(now.type)) + (gate ? '<p class="easy-line board-turn">It takes turns with the pictures in the middle. It stays for 22 seconds.</p>' : '');
      if (now.type === 'text') {
        const spoken = langs(), left = host.languagesLeft(p.text);
        html += spoken.map(function (lang) {
          const meta = host.language(lang);
          return '<div class="easy-field"><label for="boardWord-' + lang + '">' + esc(meta.label) + '</label><textarea id="boardWord-' + lang + '" data-word="' + lang + '" rows="2" maxlength="' + most + '" lang="' + lang + '" dir="' + meta.direction + '" placeholder="Type your words">' + esc(host.wordIn(p.text, lang)) + '</textarea></div>';
        }).join('') + '<p class="easy-langs' + (left.length ? ' is-short' : '') + '" data-left>' + host.wordsLine(p.text) + '</p>' + noteSpot(now.id) +
          '<div class="easy-row"><button type="button" class="easy-button" data-act="ready">Ready messages</button></div>';
      }
      if (now.type === 'image') {
        html += '<p class="board-logo"><img src="' + esc(p.src) + '" alt=""></p>' + noteSpot(now.id) + '<div class="easy-row"><button type="button" class="easy-button" data-act="picture">Choose another picture</button></div><h3>In its place</h3>' + choices('fit', [['contain', 'Show all of it'], ['cover', 'Fill the place']], p.fit || 'contain');
      }
      if (now.type === 'clock') html += row('Shows', choices('date', [['both', 'Time and date'], ['time', 'Time only']], p.showDate === false ? 'time' : 'both'));
      if (now.type === 'text' || now.type === 'clock') html += '<h3>Colour</h3>' + swatches('ink', INKS, p.color || '', true) + (now.type === 'clock' ? noteSpot(now.id) : '') + row('Line up', aligns(p.align || 'center'));
      if (now.type === 'box') html += '<h3>Colour</h3>' + swatches('fill', SWATCHES, p.fill);
      if (!gate) {
        html += row('Place', choices('move', PLACES.map(function (name, start) { return [name, PLACE_NAMES[name], name !== now.place && !swapFor(doc(), now, start) ? 'There is no room there' : '']; }), now.place)) +
          row('Width', widths(now)) +
          '<h3>Height of the whole strip</h3>' + choices('foot', [['small', 'Low'], ['medium', 'Medium'], ['large', 'High']], doc().changes.foot || 'medium');
      }
      // the languages of this screen have their boxes above: the rest is for a
      // TV that speaks others than its airport
      if (now.type === 'text') html += '<p class="easy-line"><button type="button" class="easy-link" data-act="nine">Other languages</button></p>';
      return html + '<div class="easy-row easy-part-foot"><button type="button" class="easy-button easy-bad" data-act="out">Take it out</button></div>';
    }

    function panel(always) {
      const box = $('#easyPanel');
      if (!box || !active()) return;
      askUsual();
      const typing = document.activeElement;
      if (!always && box.contains(typing) && /^(INPUT|TEXTAREA|SELECT)$/.test(typing.tagName)) return;
      if (page === 'letters') bringLetters();
      if ((page === 'bottom' || page === 'empty') && !library) readLibrary();
      if (page === 'module' && !moduleOf(module)) { page = ''; module = ''; }
      const hold = box.contains(typing) ? markOf(typing) : '';
      box.dataset.module = 'board:' + page;
      box.innerHTML = '<div class="easy-panel-main board-panel">' + (pageHtml[page] || homePage)() + '</div>';
      sayNotes();
      bottomRoom();
      const again = hold && $(hold, box);
      if (again && !again.disabled) again.focus({ preventScroll: true });
    }
    // how to find the same control again once the panel is drawn anew
    function markOf(node) {
      const names = ['act', 'value', 'go', 'add', 'pick', 'key', 'word', 'box', 'module', 'usual', 'colour'];
      const own = names.filter(function (name) { return node.dataset && node.dataset[name] !== undefined; });
      return own.length ? own.map(function (name) { return '[data-' + name + '="' + CSS.escape(node.dataset[name]) + '"]'; }).join('') : '';
    }

    function sayNotes() {
      $$('#easyPanel [data-note]').forEach(function (node) {
        const part = node.dataset.note;
        const note = notes.filter(function (item) { return item.part === part; })[0];
        const item = moduleOf(part);
        const chosen = /^customColors\./.test(part) ? (doc().changes.customColors || {})[part.slice(13)] : item ? item.props.color : /^floor(Video|When)$/.test(part) ? usualBottom() : '';
        const words = note ? noteWords(note, chosen) : '';
        node.hidden = !words;
        if (node.textContent !== words) node.textContent = words;
      });
    }
    function bottomRoom() {
      const node = $('#easyPanel [data-room]');
      const part = parts.filter(function (item) { return item.part === 'bottom'; })[0];
      if (node) node.hidden = !(ready && parts.length && (!part || part.shown === false));
    }

    // each name in its own letters: their files are asked for with this page
    let brought = false;
    function bringLetters() {
      if (brought) return;
      brought = true;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '../css/font.css?v=338';
      document.head.appendChild(link);
    }

    /* Pictures of the library -------------------------------------------------- */

    function readLibrary(then) {
      host.library(function (items) {
        library = items;
        if (then) then(); else if (active() && (page === 'bottom' || page === 'empty')) panel(false);
      });
    }
    function fromLibrary(id) { return (library || []).filter(function (item) { return libraryId(item.url) === id; })[0]; }
    function libraryPicture(id) { const item = fromLibrary(id); return item ? '<img src="' + esc(item.url) + '" alt="">' : ''; }
    function pictureList(ids) {
      return '<h3>' + (ids.length === 1 ? 'This picture' : 'They take turns') + '</h3><div class="easy-pictures">' + ids.map(function (id, index) {
        return '<button type="button" data-act="pic-out" data-value="' + index + '" title="Take it out" aria-label="Take picture ' + (index + 1) + ' out">' + libraryPicture(id) + '<i>×</i></button>';
      }).join('') + '</div><div class="easy-row"><button type="button" class="easy-button" data-act="pics">' + (ids.length < 12 ? 'Add or change pictures' : 'Change the pictures') + '</button></div>';
    }
    // tick the pictures, then one button: put(ids) keeps them
    function pickPictures(now, put) {
      let ticked = now.slice();
      const draw = function () {
        const items = (library || []).filter(function (item) { return libraryId(item.url); });
        host.window('Pick your pictures', (items.length ? '<p>Click the ones you want, 12 at most. They take turns.</p><div class="board-library">' + items.map(function (item) {
          const id = libraryId(item.url);
          return '<button type="button" data-tick="' + esc(id) + '" aria-pressed="' + (ticked.indexOf(id) !== -1) + '"><img src="' + esc(item.url) + '" alt="" loading="lazy"><small>' + esc(item.label || 'Picture') + '</small></button>';
        }).join('') + '</div>' : library ? '<p>There are no pictures yet.' + (host.mayUpload() ? '' : ' An Admin can add them.') + '</p>' : '<p>Loading the pictures…</p>') +
          (host.mayUpload() ? '<div class="easy-row"><button type="button" class="easy-button" data-upload>＋ Use a picture from this computer</button></div>' : ''),
        [['Cancel', host.close], [ticked.length > 1 ? 'Use these ' + ticked.length : 'Use it', function () { host.close(); put(ticked); }, 'go', !ticked.length]]);
        $$('#easyDialogBody [data-tick]').forEach(function (button) { button.addEventListener('click', function () {
          const id = button.dataset.tick, at = ticked.indexOf(id);
          if (at !== -1) ticked.splice(at, 1); else if (ticked.length < 12) ticked.push(id); else return;
          const scroll = $('#easyDialogBody').scrollTop;
          draw();
          $('#easyDialogBody').scrollTop = scroll;
          const again = $('#easyDialogBody [data-tick="' + id + '"]');
          if (again) again.focus({ preventScroll: true });
        }); });
        const up = $('#easyDialogBody [data-upload]');
        if (up) up.addEventListener('click', function () { host.upload('background', function (address) {
          const id = libraryId(address);
          if (id && ticked.length < 12) ticked.push(id);
          readLibrary(function () { if ($('#easyDialog').open) draw(); });
        }); });
      };
      draw();
      if (!library) readLibrary(function () { if ($('#easyDialog').open) draw(); });
    }

    /* The video at the bottom --------------------------------------------------- */

    // the name of the bottom the airport has, as a note says it
    function usualBottom() { return facts().floor === 'classic' ? oldFloor(iata).name.toLowerCase() : 'the Earth'; }
    function fromVideos(id) { return (videos || []).filter(function (item) { return libraryId(item.url) === id; })[0]; }
    function readVideos(then) {
      host.videos(function (items) {
        videos = items.filter(function (item) { return libraryId(item.url) === item.id; });
        if (then) then(); else if (active() && page === 'bottom') panel(false);
      });
    }
    // its name, the button for another, and its days: all of them, or from one to another
    function videoPart(c) {
      const item = fromVideos(c.floorVideo), when = c.floorWhen;
      if (!videos) readVideos();
      return '<h3>This video</h3><p class="easy-line board-video-name">' + esc(item ? item.label || 'A video' : videos ? 'A video that is not in the library now' : 'A video') + '</p>' +
        '<div class="easy-row"><button type="button" class="easy-button" data-act="video-pick">Choose another video</button></div>' +
        '<h3>When</h3>' + choices('when', [['always', 'All the time'], ['days', 'Only some days']], when ? 'days' : 'always') +
        (when ? '<div class="board-days"><span>Only from</span>' + dayFields('from', when.from) + '<span>to</span>' + dayFields('to', when.to) + '</div>' : '') +
        '<p class="easy-line board-days-line" data-days>' + esc(daysLine(when)) + '</p>';
    }
    function dayFields(which, day) {
      const at = String(day).split('-').map(Number);
      return '<span class="board-day"><select data-pick="' + which + 'Month" aria-label="' + (which === 'from' ? 'First' : 'Last') + ' month">' + MONTHS.map(function (name, index) {
        return '<option value="' + (index + 1) + '"' + (index + 1 === at[0] ? ' selected' : '') + '>' + name + '</option>';
      }).join('') + '</select><select data-pick="' + which + 'Day" aria-label="' + (which === 'from' ? 'First' : 'Last') + ' day">' + MONTH_DAYS.slice(at[0] - 1, at[0]).map(function (most) {
        let out = '';
        for (let date = 1; date <= most; date += 1) out += '<option value="' + date + '"' + (date === at[1] ? ' selected' : '') + '>' + date + '</option>';
        return out;
      }).join('') + '</select></span>';
    }
    // one video of the library, with Upload: put(id) keeps it
    function pickVideo(now, put) {
      const draw = function () {
        const items = videos || [];
        host.window('Pick your video', (items.length ? '<p>Click the one you want. It plays without sound, again and again.</p><div class="board-library is-videos">' + items.map(function (item) {
          const id = libraryId(item.url);
          return '<button type="button" data-video="' + esc(id) + '" aria-pressed="' + (id === now) + '"><video src="' + esc(item.url) + '#t=1" muted playsinline preload="metadata"></video><small>' + esc(item.label || 'Video') + '</small></button>';
        }).join('') + '</div>' : videos ? '<p>There are no videos yet.' + (host.mayUpload() ? '' : ' An Admin can add them.') + '</p>' : '<p>Loading the videos…</p>') +
          (host.mayUpload() ? '<div class="easy-row"><button type="button" class="easy-button" data-upload>＋ Use a video from this computer</button></div>' : ''),
        [['Cancel', host.close]]);
        $$('#easyDialogBody [data-video]').forEach(function (button) { button.addEventListener('click', function () { host.close(); put(button.dataset.video); }); });
        const up = $('#easyDialogBody [data-upload]');
        if (up) up.addEventListener('click', function () { host.uploadVideo(function (address) {
          const id = libraryId(address);
          readVideos(function () { if ($('#easyDialog').open) host.close(); if (id) put(id); });
        }); });
      };
      draw();
      readVideos(function () { if ($('#easyDialog').open) draw(); });
    }
    function putVideo(id) {
      const changes = Object.assign({}, doc().changes);
      delete changes.floorPics;
      changes.floor = 'video'; changes.floorVideo = id;
      doc().changes = tidyChanges('fids', changes);
      done();
    }

    /* What a press in the panel does ------------------------------------------- */

    function blocksNow() {
      const b = doc().changes.blocks || {};
      return { map: b.map !== false, order: b.order || BOXES.slice() };
    }
    function setBlocks(map, order) {
      const whole = { aircraft: true, media: true, map: map, order: order };
      setChange(doc(), 'blocks', map && same(order, BOXES) ? undefined : whole);
      done();
    }
    function setLangs(first, second) {
      const list = [first].concat(second && second !== first ? [second] : []);
      choose('langs', list, facts().langs);
    }
    function setNight(change) {
      const plan = Object.assign({}, doc().changes.dayNight || NIGHT_START, change);
      if (plan.dayStart === plan.nightStart) { host.toast('Night and day cannot begin at the same time.'); panel(true); return; }
      setChange(doc(), 'dayNight', plan);
      done();
    }
    function inkOf(module, value) { if (value) module.props.color = value; else delete module.props.color; doc().modules = tidyModules(doc().modules); }

    const acts = {
      look: function (value) {
        ownOpen = false;
        const now = doc(), own = now.changes.customColors;
        if (value === DARK.value) {
          if (own && !isDark(own)) ownKept = { id: now.id, paint: own };
          setColours(DARK.paint);
        } else {
          setChange(now, 'theme', value || undefined);
          // the day or the night look still has colours of its own: the ones from before Dark was tried
          if (keptOwn() && isDark(now.changes.customColors)) now.changes = tidyChanges(now.family, Object.assign({}, now.changes, { customColors: keptOwn() }));
        }
        done();
      },
      belt: function (value) {
        ownOpen = false;
        const hit = value === 'list' ? { paint: beltOfList(facts().listPaint) } : BELT_LOOKS.filter(function (item) { return item.value === value; })[0];
        setChange(doc(), 'customColors', hit ? inOrder(hit.paint, COLOUR_KEYS.bids) : undefined); done();
      },
      own: function () {
        if (doc().family === 'fids' && doc().changes.theme === 'custom' && (ownOpen || !isDark(doc().changes.customColors))) return;
        setColours(isDark(doc().changes.customColors) && keptOwn() || readable(paintOf(doc(), facts())));
        ownOpen = true;
        done();
      },
      sets: function () {
        const list = colourSets(facts().sets, function (colors) { return fullPaint(doc().family, colors, paintOf(doc(), facts())); });
        const used = function (set) { return same(set.paint, doc().changes.customColors); };
        // the set in use is always among the first ones shown
        const at = list.findIndex(used);
        if (at >= SETS_SHOWN) list.unshift(list.splice(at, 1)[0]);
        const draw = function (all) {
          host.window('Colour sets saved for ' + iata, '<div class="board-tiles is-sets">' + (all ? list : list.slice(0, SETS_SHOWN)).map(function (set, index) { return tile('set', String(index), paintPicture(set.paint), set.name, used(set)); }).join('') + '</div>',
            [['Cancel', host.close]].concat(all || list.length <= SETS_SHOWN ? [] : [['Show all ' + list.length, function () { draw(true); }]]));
          $$('#easyDialogBody [data-act="set"]').forEach(function (button) { button.addEventListener('click', function () { host.close(); setColours(list[Number(button.dataset.value)].paint); done(); }); });
        };
        draw(false);
      },
      rowSize: function (value) { choose('rowSize', value, facts().rowSize); },
      font: function (value) { choose('font', value, facts().font); },
      band: function (value) { choose('band', value); },
      'logo-pick': function () { host.pickPicture(function (src) { setChange(doc(), 'logo', inOrder(Object.assign({}, doc().changes.logo, { url: src }), INSIDE.logo)); done(); }, picture); },
      logoSize: function (value) {
        const next = Object.assign({}, doc().changes.logo, { size: value });
        if (usualConfig && value === facts().logoSize) delete next.size;
        setChange(doc(), 'logo', next.url || next.size ? next : undefined); done();
      },
      // a piece on or off: the weather has a usual of the airport, the rest are shown as usual
      piece: function (key) {
        if (key === 'hideWeather') { choose('hideWeather', !weatherHidden(), facts().hideWeather); return; }
        if (PAGE_KEYS.pieces.indexOf(key) === -1) return;
        setChange(doc(), key, doc().changes[key] ? undefined : true); done();
      },
      corners: function (value) { setChange(doc(), 'corners', value === 'square' ? 'square' : undefined); done(); },
      floor: function (value) {
        if (value === 'pictures') { acts.pics(); return; }
        if (value === 'video') { acts['video-pick'](); return; }
        choose('floor', value, facts().floor);
      },
      'video-pick': function () { pickVideo(doc().changes.floorVideo || '', putVideo); },
      when: function (value) {
        if (value === 'always') setChange(doc(), 'floorWhen', undefined);
        else if (!doc().changes.floorWhen) setChange(doc(), 'floorWhen', firstDays(Date.now()));
        done();
      },
      message: function (value) {
        const on = (doc().changes.tickerMessages || facts().messages).slice(), at = on.indexOf(value);
        if (at === -1) on.push(value); else on.splice(at, 1);
        choose('tickerMessages', MESSAGES.map(function (item) { return item[0]; }).filter(function (id) { return on.indexOf(id) !== -1; }), facts().messages);
      },
      night: function (value) { if (value === 'on') { night = true; setNight({}); } else { night = false; setChange(doc(), 'dayNight', undefined); done(); } },
      nightLook: function (value) { night = true; setNight({ night: value }); },
      left: function (value) { acts.shift(value, -1); },
      right: function (value) { acts.shift(value, 1); },
      shift: function (value, by) {
        const now = blocksNow(), shown = now.order.filter(function (key) { return key !== 'map' || now.map; }), at = shown.indexOf(value);
        const other = shown[at + by];
        if (!other) return;
        const order = now.order.slice();
        order[now.order.indexOf(value)] = other; order[now.order.indexOf(other)] = value;
        picked = value;
        setBlocks(now.map, order);
      },
      map: function (value) { setBlocks(value === 'show', blocksNow().order); },
      bg: function (value) {
        if (value === 'custom') { acts.pics(); return; }
        setChange(doc(), 'bg', value ? { mode: value } : undefined); done();
      },
      pics: function () {
        const floor = page === 'bottom', c = doc().changes;
        pickPictures((floor ? c.floorPics : c.bg && c.bg.pics) || [], function (ids) { putPictures(floor, ids); });
      },
      'pic-out': function (value) {
        const floor = page === 'bottom', ids = (floor ? doc().changes.floorPics : doc().changes.bg.pics).slice();
        ids.splice(Number(value), 1);
        putPictures(floor, ids);
      },
      ready: function () {
        const now = moduleOf(module);
        host.pickReady(function (map) { now.props.text = map; host.close(); done(); }, host.close, mostLetters(now));
      },
      nine: function () {
        const now = moduleOf(module);
        host.languagesWindow(now.props.text, function (map) { now.props.text = map || {}; show(); host.keepSoon(); }, done, mostLetters(now));
      },
      picture: function () { const now = moduleOf(module); host.pickPicture(function (src) { now.props.src = src; done(); }, picture); },
      fit: function (value) { moduleOf(module).props.fit = value; done(); },
      date: function (value) { moduleOf(module).props.showDate = value === 'both'; done(); },
      align: function (value) { moduleOf(module).props.align = value; done(); },
      ink: function (value) { inkOf(moduleOf(module), value); done(); },
      fill: function (value) { moduleOf(module).props.fill = value; done(); },
      move: function (value) { if (moveTo(doc(), moduleOf(module), PLACES.indexOf(value))) done(); },
      span: function (value) {
        const now = moduleOf(module), span = Number(value), start = startFor(doc(), now, span);
        if (start === -1) return;
        now.span = span; now.place = PLACES[start];
        done();
      },
      foot: function (value) { setChange(doc(), 'foot', value === 'medium' ? undefined : value); done(); },
      out: function () { takeOut(module); }
    };
    function putPictures(floor, ids) {
      if (floor) {
        const changes = Object.assign({}, doc().changes);
        if (ids.length) { changes.floor = 'pictures'; changes.floorPics = ids; } else { delete changes.floor; delete changes.floorPics; }
        doc().changes = tidyChanges('fids', changes);
      } else setChange(doc(), 'bg', ids.length ? { mode: 'custom', pics: ids } : undefined);
      done();
    }

    function onPanelClick(event) {
      if (!active()) return;
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      const d = button.dataset;
      if (d.go !== undefined) go(d.go);
      else if (d.module) pick('module:' + d.module);
      else if (d.add) add(d.add);
      else if (d.box) { picked = d.box; panel(true); lines(); }
      else if (d.placeHere) { if (placing) place(placing.type, placing.props, d.placeHere); }
      else if (d.usual) backToUsual();
      else if (d.allUsual !== undefined) {
        doc().changes = { v: 1 }; doc().modules = [];
        page = ''; picked = ''; module = '';
        turned();
        done('Everything is back to the usual. Undo brings your changes back.');
      } else if (d.act && acts[d.act]) acts[d.act](d.value);
    }
    // a colour while it is being looked for: the board follows, and the last one is kept
    function colourTo(input) {
      const what = input.dataset.colour, value = input.value.toLowerCase();
      if (what === 'part') setColours(Object.assign({}, doc().changes.customColors, (function () { const one = {}; one[input.dataset.key] = value; return one; })()));
      if (what === 'band') setChange(doc(), 'band', value);
      if (what === 'ink') inkOf(moduleOf(module), value);
      if (what === 'fill') moduleOf(module).props.fill = value;
    }
    function onPanelInput(event) {
      if (!active()) return;
      const field = event.target, d = field.dataset;
      if (d.colour) { colourTo(field); show(); sayNotes(); return; }
      if (d.word) {
        const now = moduleOf(module), value = plain(now.props.text) ? now.props.text : {}, ready = host.isReady(value);
        const map = {};
        // typed over a ready message, the other languages would still say the
        // old sentence, on the TV too: they go, and their fields are empty
        if (!ready) Strings.LANGS.forEach(function (lang) { if (value[lang]) map[lang] = value[lang]; });
        else $$('#easyPanel [data-word]').forEach(function (other) { if (other !== field) other.value = ''; });
        const typed = field.value.trim();
        if (typed) map[d.word] = typed; else delete map[d.word];
        now.props.text = map;
        // longer or shorter words fit other widths
        const wide = $('#easyPanel [data-act="span"]');
        if (wide) wide.parentNode.outerHTML = widths(now);
        show(); lines();
        const line = $('#easyPanel [data-left]');
        line.textContent = host.wordsLine(map);
        line.classList.toggle('is-short', host.languagesLeft(map).length > 0);
        host.keepSoon();
      }
    }
    function onPanelChange(event) {
      if (!active()) return;
      const field = event.target, d = field.dataset;
      if (d.colour) { colourTo(field); done(); return; }
      if (d.word) { host.keep(); return; }
      if (d.pick === 'lang1') { const now = langs(); setLangs(field.value, now[1] === field.value ? now[0] : now[1]); }
      if (d.pick === 'lang2') { const now = langs(); if (field.value === now[0] && !Strings.isFrFirst(iata)) setLangs(now[1] || now[0], now[0]); else setLangs(now[0], field.value); }
      if ((d.pick === 'nightStart' || d.pick === 'dayStart') && /^([01]\d|2[0-3]):[0-5]\d$/.test(field.value)) { const one = {}; one[d.pick] = field.value; setNight(one); }
      const days = /^(from|to)(Month|Day)$/.exec(d.pick || ''), when = doc().changes.floorWhen;
      if (days && when && /^\d{1,2}$/.test(field.value)) {
        const next = Object.assign({}, when), value = Number(field.value);
        next[days[1]] = dayMoved(when[days[1]], days[2] === 'Month' ? value : 0, days[2] === 'Day' ? value : 0);
        setChange(doc(), 'floorWhen', next); done();
      }
    }
    // the row of the list a pointer is on shows its part on the picture
    function onPanelOver(event) {
      if (!active()) return;
      const row = event.target.closest('.board-list [data-go], .board-list [data-module], .board-boxes [data-box]');
      const next = !row ? '' : row.dataset.module ? 'module:' + row.dataset.module : row.dataset.box || (PAGES[doc().family].filter(function (item) { return item[0] === row.dataset.go; })[0] || [])[2] || '';
      if (next === hover) return;
      hover = next;
      lines();
    }

    /* For the Studio ------------------------------------------------------------ */

    // the board on the whole screen, as it would stand on a TV
    function wholeScreen() {
      const box = stage();
      let whole = false;
      const onWhole = function () { if (document.fullscreenElement === box) { whole = true; layout(); } else if (whole) shut(); };
      const shut = function () {
        document.removeEventListener('fullscreenchange', onWhole);
        if (document.fullscreenElement === box) { try { document.exitFullscreen().catch(function () {}); } catch (error) {} }
        box.classList.remove('is-whole', 'studio-preview-overlay');
        box.closePreview = null;
        layout();
      };
      hover = '';
      // after this click has gone by: it would close it again
      setTimeout(function () { box.closePreview = shut; }, 0);
      box.classList.add('is-whole', 'studio-preview-overlay');
      document.addEventListener('fullscreenchange', onWhole);
      layout();
      $('.board-over', box).focus({ preventScroll: true });
      if (box.requestFullscreen) { try { box.requestFullscreen().catch(function () {}); } catch (error) {} }
    }

    // Esc, one thing at a time: adding is called off, then the part is left
    function back() {
      if (placing) { go(''); return true; }
      if (page) { go(''); const over = $('.board-over', stage()); if (over) over.focus({ preventScroll: true }); return true; }
      return false;
    }
    function key(event) {
      if ((event.key === 'Delete' || event.key === 'Backspace') && page === 'module' && moduleOf(module)) { event.preventDefault(); takeOut(module); }
    }
    function fresh() {
      if (empty || arrivals || upright) close();
      page = ''; picked = ''; module = ''; placing = null; hover = ''; night = false; upright = false;
      empty = false; noFlight = false; arrivals = false;
    }

    function draw() {
      if (!active()) return;
      stage().hidden = false;
      open(false);
      layout();
      show();
      bar();
    }
    // the design is left: its picture for the start page is the one on screen,
    // when the board has had the time to draw the last change (the Earth is the
    // slowest); if not, it is taken there
    function leave() {
      if (frame && ready && Date.now() - shownAt > 5000 && !upright && !night && !empty && !arrivals && isBoard(doc()) && mapIs(frame.contentDocument) && sent === JSON.stringify([shownDocument(doc(), false).changes, shownDocument(doc(), false).modules])) {
        try { shots[lookKey(doc())] = frozen(frame.contentWindow); } catch (error) {}
      }
      close();
      fresh();
    }

    /* ── THE SMALL PICTURES OF THE START PAGE ────────────────────────────────
       Each one is the real board, taken once and then still: the page of the
       board is opened out of sight, one at a time and one after the other, and
       a copy of what it shows, with no script and nothing that moves, is what
       stays on the card. Copies are made for the cards on screen only. */

    const shots = {};
    const wanted = {};
    let failed = {};
    let seeing = null, worker = null, working = false, callOff = null;

    function pictureHtml(design) {
      const name = lookKey(design);
      wanted[name] = design;
      return '<span class="scene-thumb board-thumb" data-shot="' + esc(name) + '" aria-hidden="true"></span>';
    }
    function fill() {
      if (!seeing) seeing = new IntersectionObserver(function (list) {
        list.forEach(function (item) {
          item.target.dataset.seen = item.isIntersecting ? 'yes' : '';
          if (item.isIntersecting) hang(item.target); else item.target.innerHTML = '';
        });
        work();
      }, { rootMargin: '200px' });
      $$('.board-thumb').forEach(function (node) { if (!node.dataset.watched) { node.dataset.watched = 'yes'; seeing.observe(node); } });
    }
    function hang(node) {
      const html = shots[node.dataset.shot];
      if (!html || node.firstChild) return;
      const still = document.createElement('iframe');
      // the copy is looked at: no script runs in it, no click and no key reach it
      still.setAttribute('sandbox', 'allow-same-origin');
      still.inert = true;
      still.tabIndex = -1;
      still.title = '';
      still.srcdoc = html;
      const fit = function () { still.style.transform = 'scale(' + node.clientWidth / 1920 + ')'; };
      fit();
      still.addEventListener('load', function () {
        fit();
        // nothing moves in a still picture, whatever the styles of the board say
        try { still.contentDocument.getAnimations().forEach(function (item) { item.pause(); }); } catch (error) {}
        still.classList.add('is-there');
      });
      node.appendChild(still);
    }
    function refit() { $$('.board-thumb > iframe').forEach(function (still) { still.style.transform = 'scale(' + still.parentNode.clientWidth / 1920 + ')'; }); }
    function next() {
      const node = $$('.board-thumb').filter(function (item) { const name = item.dataset.shot; return item.dataset.seen && !shots[name] && !failed[name] && wanted[name]; })[0];
      return node ? node.dataset.shot : '';
    }
    function work() {
      if (working) return;
      const name = host.view() === 'start' && !document.hidden ? next() : '';
      if (!name) { rest(); return; }
      working = true;
      take(wanted[name]).then(function (html) {
        working = false;
        // null: called off half way, so it is taken another time
        if (html) shots[name] = html; else if (html !== null) failed[name] = true;
        $$('.board-thumb').forEach(function (node) {
          if (failed[node.dataset.shot]) node.dataset.none = 'yes'; else delete node.dataset.none;
          if (node.dataset.seen) hang(node);
        });
        work();
      });
    }
    // the page out of sight goes, and a picture that was being taken with it
    function rest() {
      if (callOff) callOff();
      if (!worker) return;
      worker.frame.remove();
      window.removeEventListener('message', worker.heard);
      worker = null;
    }
    // the box of the map: its streets, or the still map that stands in for them.
    // The board draws its gate anew now and then, and for a moment has neither.
    function mapIs(page) {
      const box = page && page.getElementById('gateMapBox'), still = page && page.getElementById('ocDesignMap');
      if (!box || box.offsetWidth < 40 || box.offsetHeight < 40) return true;
      return still ? still.dataset.ready === '1' : !!box.querySelector('img.leaflet-tile-loaded');
    }
    function bottomIs(page, design) {
      const earth = (design.changes.floor || usualOf('fids', iata, usualConfig, window.BoardStrings).floor) === 'earth';
      return design.family !== 'fids' || !!OWN_FLOOR[iata] || !page || (page.documentElement.getAttribute('data-fids-floor') === 'earth') === earth;
    }
    function take(design) {
      if (worker && worker.family !== design.family) rest();
      return new Promise(function (give) {
        let started = Date.now(), quiet = null, end = null;
        const finish = function (html) {
          clearTimeout(quiet); clearTimeout(end);
          if (worker) worker.then = null;
          callOff = null;
          give(html);
        };
        const snap = function () { let html = ''; try { html = frozen(worker.frame.contentWindow); } catch (error) {} finish(html); };
        callOff = function () { finish(null); };
        end = setTimeout(function () { if (worker.ready) snap(); else { finish(''); rest(); } }, WAIT_MS);
        // the board goes on saying where its parts are while it draws: the
        // picture is taken once it has been quiet for a moment, and once the
        // Earth has come or gone (the board looks at that once a second) and
        // the map of a gate is there
        const settle = function () {
          clearTimeout(quiet);
          const spent = Date.now() - started;
          quiet = setTimeout(function () { const page = worker.frame.contentDocument; if (spent < 8000 && !(bottomIs(page, design) && mapIs(page))) settle(); else snap(); }, spent > 4000 ? 50 : 700);
        };
        const ask = function () { worker.rev += 1; worker.frame.contentWindow.postMessage({ type: MSG, v: 1, action: 'show', rev: worker.rev, document: shownDocument(design, false) }, location.origin); };
        if (!worker) {
          const made = document.createElement('iframe');
          made.className = 'board-worker'; made.inert = true; made.tabIndex = -1; made.title = ''; made.setAttribute('aria-hidden', 'true');
          worker = { frame: made, family: design.family, ready: false, rev: 0, then: null };
          worker.heard = function (event) { if (worker && event.source === worker.frame.contentWindow && plain(event.data) && event.data.type === MSG && worker.then) worker.then(event.data); };
          window.addEventListener('message', worker.heard);
          made.src = addressOf(design.family);
          document.body.appendChild(made);
        }
        worker.then = function (m) {
          // the wait for the Earth begins when its board is there, not before
          if (m.event === 'ready') { worker.ready = true; started = Date.now(); ask(); }
          else if (m.event === 'refused') finish('');
          else if (worker.rev) settle();
        };
        if (worker.ready) ask();
      });
    }

    window.addEventListener('message', heard);
    window.addEventListener('resize', function () {
      if (!active()) { refit(); return; }
      layout();
      // the colours of the airport's logo have come in: the small drawings follow
      const was = usual;
      if (page === 'colours' && facts() && usual !== was) panel(true);
    });
    document.addEventListener('visibilitychange', work);
    const box = $('#easyPanel');
    box.addEventListener('click', onPanelClick);
    box.addEventListener('input', onPanelInput);
    box.addEventListener('change', onPanelChange);
    box.addEventListener('pointerover', onPanelOver);
    box.addEventListener('pointerleave', function () { if (active() && hover) { hover = ''; lines(); } });

    return {
      draw: draw, panel: panel, leave: leave, fresh: fresh, back: back, key: key, wholeScreen: wholeScreen, pictureHtml: pictureHtml, fill: fill,
      // the start page is left: a picture that could not be had is asked for again next time
      rest: function () { failed = {}; rest(); },
      hide: function () { const node = stage(); if (node) node.hidden = true; close(); },
      mainLanguage: function () { return langs()[0]; },
      state: function () { return { ready: ready, rev: rev, parts: parts, places: places, notes: notes, page: page, picked: picked, module: module, hover: hover, placing: !!placing, late: late }; }
    };
  }

  // A still copy of a page: what moves stands where it is now, what is drawn
  // by a script is a picture, and no script comes along.
  function frozen(win) {
    const page = win.document;
    const all = Array.from(page.querySelectorAll('*'));
    const moving = new Set();
    page.getAnimations().forEach(function (item) { const target = item.effect && item.effect.target; if (target && !item.effect.pseudoElement) moving.add(target); });
    const copy = page.documentElement.cloneNode(true);
    const twins = [copy].concat(Array.from(copy.querySelectorAll('*')));      // `all` begins with the page itself
    all.forEach(function (node, index) {
      const twin = twins[index];
      if (node.id === 'ocFloor') moving.delete(node);      // the Earth still coming in: whole, as it will be
      if (moving.has(node)) {
        const now = win.getComputedStyle(node);
        twin.style.setProperty('transform', now.transform, 'important');
        twin.style.setProperty('opacity', now.opacity, 'important');
        // here, for the board has rules of its own that are stronger than `calm`
        twin.style.setProperty('animation', 'none', 'important');
      }
      if (node.tagName === 'CANVAS') {
        const still = page.createElement('img');
        try { still.src = node.toDataURL('image/webp', 0.7); } catch (error) {}
        still.id = node.id; still.className = node.className;
        const now = win.getComputedStyle(node);
        still.style.cssText = node.style.cssText + ';width:' + now.width + ';height:' + now.height;
        twin.replaceWith(still);
      }
      // a weather picture that moves by itself: drawn once, as it is now
      if (node.tagName === 'IMG' && /\/animated\/|\.gif(\?|$)/i.test(node.src) && node.complete && node.naturalWidth) {
        const box = page.createElement('canvas');
        box.width = Math.max(1, node.clientWidth * 2); box.height = Math.max(1, node.clientHeight * 2);
        try {
          const scale = Math.min(box.width / node.naturalWidth, box.height / node.naturalHeight), w = node.naturalWidth * scale, h = node.naturalHeight * scale;
          box.getContext('2d').drawImage(node, (box.width - w) / 2, (box.height - h) / 2, w, h);
          twin.removeAttribute('srcset');
          twin.src = box.toDataURL('image/webp', 0.9);
        } catch (error) {}
      }
    });
    // the loading screen of the board may still be fading: it is never in the picture
    copy.querySelectorAll('#fidsLoader,script,iframe,video,audio,noscript,link[rel=preload],link[rel=manifest],meta[http-equiv]').forEach(function (node) { node.remove(); });
    const base = page.createElement('base');
    base.href = win.location.href;
    const calm = page.createElement('style');
    calm.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}';
    const top = copy.querySelector('head');
    top.prepend(base);
    top.append(calm);
    return '<!DOCTYPE html>' + copy.outerHTML;
  }

  return {
    colourSets,
    FAMILIES, KEYS, PLACES, MOST, LOOKS, DARK, BELT_LOOKS, LETTERS, MESSAGES, PARTS, PAGES, COLOUR_KEYS,
    isBoard, normalize, newDocument, lookKey, changed, setChange, tidyChanges, tidyModules, picture, libraryId, fitFor, freePlaces, roomFor, startFor, swapFor, moveTo, fits, mostLetters, longest,
    usualOf, paintOf, oldFloor, dayName, daysLine, firstDays, dayMoved, beltOfList, apart, readable, noteWords, refusedLine, shownDocument, partAt, editor, frozen
  };
});
