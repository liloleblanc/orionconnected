(function () {
  'use strict';

  const Schema = window.OrionStudioSchema;
  const Render = window.OrionStudioRender;
  const Airports = window.OrionStudioAirports;
  const StudioData = window.OrionStudioData;
  if (!Schema || !Render || !Airports || !StudioData) throw new Error('Display player dependencies did not load.');

  const params = new URLSearchParams(location.search);
  // ── ON A TV (v24237) ────────────────────────────────────────────────────
  // A paired TV whose line in the Screens list names a Studio design opens
  // here: ?ap=YQM&screen=ABC234&design=<id> (fids-core.js _fidsScreenDrift,
  // screen.html and rotate.html send it). It plays the published version,
  // read from the server, and keeps following its line with the refresh of
  // the boards: the design cleared or changed, the line moved or forgotten,
  // it goes where the line says within the same 30 seconds. A design that is
  // missing, broken or fails to draw sends it to its normal board, with a
  // note kept here so the board does not send it straight back (for ten
  // minutes). The flights are the live rows of the airport only, never an
  // example or a flight somebody typed, the words are the design's own, each
  // marked with the language it is written in, and nothing of the operator is
  // drawn. ?design= without ?screen= is the same published design for staff
  // to look at; with no design in the address there is nothing to play, and
  // the page says so in one line, with a link to the Studio.
  const API = 'https://fids-proxy.n-leblanc1984.workers.dev';
  const SCREEN_RE = /^[A-HJ-NP-Z2-9]{6}$/;
  const DESIGN_RE = /^[A-Za-z0-9_-]{3,64}$/;
  const OFF_KEY = 'oc_screen_design_off';
  // v24278 — a TV can be a check-in screen too
  const TV_BOARD_RE = /^(fids|gids|bids|checkin)$/;
  const FOLLOW_MS = 30000;
  const DESIGN_MS = 60000;
  const DOCK_MS = 300000;
  // v24315 - A NEW VERSION OF THE SITE REACHES A SCREEN THAT PLAYS FOR WEEKS, as
  // the boards do it (fids-core.js BUILD WATCHDOG): this page is asked for every
  // three minutes, and one that brings another version of this file is loaded.
  const BUILD_MS = 180000;
  const BUILD_RE = /studio-player\.js\?v=([0-9][0-9.-]*)/;
  const BUILD = (BUILD_RE.exec(document.currentScript && document.currentScript.src || '') || [])[1] || '';
  const WX_MS = 30 * 60000;
  const WX_RETRY_MS = 5 * 60000;
  const tvScreen = SCREEN_RE.test(params.get('screen') || '') ? params.get('screen') : '';
  const liveDesign = DESIGN_RE.test(params.get('design') || '') ? params.get('design') : '';
  const liveAirport = /^[A-Za-z0-9]{3,4}$/.test(params.get('ap') || '') ? params.get('ap') : '';
  const tvMode = !!(tvScreen && liveDesign && liveAirport);
  // the airport the Studio opens for at this address (studio.js): the link,
  // the address, else the airport this browser last showed on a board
  function rememberedAirport() {
    try { return sessionStorage.getItem('fids_airport') || localStorage.getItem('fids_airport') || ''; } catch (error) { return ''; }
  }
  const airport = liveDesign && liveAirport ? Airports.contextForCode(liveAirport) : Airports.resolve(location.hostname, location.search, rememberedAirport());
  const fixedLanguage = params.get('lang') || '';

  const $ = function (selector) { return document.querySelector(selector); };

  let dataAdapter = null;
  let pilotRouterPromise = null;
  let documentModel = null;
  let documentVersion = 0;
  let flightRows = [];
  let arrivalRows = [];
  let flightRowsLoaded = false;
  let weatherNow = null;
  let languageIndex = 0;
  let flightsDown = false;
  let destinationWeather = null;
  let ownLogo = '';
  // v24329 - and the other logos the airport gave its screens (Render.kitOf)
  let airportKit = null;
  let destinationWeatherOf = '', placeAsked = '';   // the place that reading is of, and the last one asked for
  const weatherAt = {};
  // the TV's line as its address carries it (the board, its gate or belt):
  // where it goes when nothing could be read at the start, offline, rather
  // than the pairing page; the line read from the server replaces it
  let tvLine = tvMode && TV_BOARD_RE.test(params.get('board') || '') ? {
    provisional: true, claimed: true, airport: liveAirport.toUpperCase(), board: params.get('board'),
    gate: /^[A-Z]?[0-9]{1,3}[A-Z]?$/i.test(params.get('gate') || '') ? params.get('gate') : '',
    belt: /^[A-Z0-9]{1,3}(-[A-Z0-9]{1,3})?$/i.test(params.get('belt') || '') ? params.get('belt') : '',
    emergency: params.get('emergency') === '1'
  } : null;
  let tvLanguages = null;
  let leaving = false;
  // v24318 — the emergency screen of the airport is on (the line says so, and
  // the address until the line is read). The TV then never leaves for a board:
  // a design that cannot be played gives way to the ready red screen, which is
  // drawn from the words on this page (Render.emergencyDocument).
  function emergencyOn() { return tvMode && (tvLine && !tvLine.provisional ? !!tvLine.emergency : params.get('emergency') === '1' || liveDesign === Render.EMERGENCY_ID); }
  // What the address of this TV had of its own before that (a belt, a turned
  // screen, its languages) and its line does not have: kept by the page it came
  // from (fids-core.js _fidsScreenOwnKeep), for the red screen to hang the same
  // way and for the address it goes back to. Nothing once it is another TV's.
  const OWN_KEY = 'oc_screen_own', OF_THE_LINE = ['ap', 'screen', 'board', 'gate', 'design', 'emergency'];
  function ownOf(line) {
    const own = {};
    try {
      const kept = JSON.parse(localStorage.getItem(OWN_KEY) || 'null');
      if (!kept || !line || kept.id !== tvScreen || kept.airport !== line.airport || kept.board !== line.board || kept.gate !== (line.gate || '')) return own;
      new URLSearchParams(kept.own || '').forEach(function (value, key) {
        if (/^[a-z]{1,16}$/i.test(key) && value.length <= 64 && OF_THE_LINE.indexOf(key) === -1) own[key] = value;
      });
    } catch (error) {}
    return own;
  }
  function keepOwn(line) {
    try {
      const own = new URLSearchParams(location.search);
      OF_THE_LINE.forEach(function (key) { own.delete(key); });
      localStorage.setItem(OWN_KEY, JSON.stringify({ id: tvScreen, airport: line.airport, board: line.board, gate: line.gate || '', own: own.toString().slice(0, 400) }));
    } catch (error) {}
  }
  // the address it goes back to, with what the line does not say
  function asBefore(address, line) {
    const own = ownOf(line), said = new URLSearchParams(address.split('?')[1] || '');
    try { localStorage.removeItem(OWN_KEY); } catch (error) {}
    return Object.keys(own).reduce(function (whole, key) { return said.has(key) ? whole : whole + '&' + encodeURIComponent(key) + '=' + encodeURIComponent(own[key]); }, address);
  }
  function readyRed() { return !!documentModel && documentModel.id === Render.EMERGENCY_ID; }
  function redDocument() {
    const upright = window.innerHeight > window.innerWidth || !!turnedBy();
    return Render.emergencyDocument(airport, tvLanguages && tvLanguages.length ? BoardStrings.frenchFirst(tvLanguages, airport.iata) : [], upright);
  }
  function showRed() { documentModel = redDocument(); documentVersion = 0; }

  // Nothing to play: no design in the address, or one that cannot be had. One
  // line for whoever opened the page, and the way to the Studio.
  // v24284 — in the words of the Studio, which has no Publish: why (setupWhy,
  // loadLiveDesign) and what to do
  let setupWhy = '';
  function renderSetup() {
    $('#playerFrame').hidden = true;
    $('#playerBadge').hidden = true;
    $('#playerSetup').hidden = false;
    $('#playerSetupCopy').textContent = !liveDesign ? 'Nothing to show yet. Pick a design in the Studio.'
      : setupWhy === 'offline' ? 'The design could not be read. Check the internet, then reload.'
      : setupWhy === 'retired' ? 'This kind of screen cannot go on a TV.'
      : 'The design “' + liveDesign + '” is not on a TV of ' + airport.iata + ' yet. Open it in the Studio and put it on the board, then reload.';
    $('#playerSetupLink').innerHTML = '<a href="index.html' + (liveAirport ? '?ap=' + encodeURIComponent(airport.iata) : '') + '">Open the Studio</a>';
  }

  // v23970 — the clock and date in the language on screen, from the boards'
  // one clock (board-strings.js): 5:35pm in English, 17:35 in the others.
  function clockNow(language) {
    const timezone = documentModel && documentModel.airport.timezone;
    const lang = BoardStrings.isLang(language) ? language : 'en';
    const now = new Date();
    // v24042 — the clock prints BoardStrings.clockNow: the real time on a
    // screen, 10:10 with ?clock=1010 (a picture of one). The date and the
    // scene rules' minutes stay real.
    const shown = BoardStrings.clockNow(now, timezone);
    let time, date, minutes, time24 = '';
    // v24238 — the 24-hour form, for a clock block set to 24 hours
    try { time24 = BoardStrings.time(shown, lang, timezone, { clock24: true }); } catch (error) {}
    try {
      time = BoardStrings.time(shown, lang, timezone);
      date = BoardStrings.date(now, lang, { weekday: 'long', month: 'long', day: 'numeric' }, timezone);
      // minutes since midnight at the airport: any language's 24-hour clock
      // (v24321: by the clock all the TVs share, so that a look comes on everywhere at once)
      const parts = BoardStrings.time(new Date(sharedNow(now.getTime())), lang, timezone, { clock24: true }).split(':');
      minutes = Number(parts[0]) * 60 + Number(parts[1]);
    } catch (error) {
      time = BoardStrings.time(shown, lang);
      date = BoardStrings.date(now, lang, { weekday: 'long', month: 'long', day: 'numeric' });
      minutes = now.getHours() * 60 + now.getMinutes();
    }
    return { time: time, time24: time24, date: date, minutes: minutes };
  }

  // The gate of a gate screen, the belt of a belt screen: the one of the line
  // of the TV; on this computer (v24307), the one in the address (&gate=4).
  function ownPlace(board, place) {
    if (tvLine) return tvLine.board === board && tvLine[place] || '';
    if (tvMode || !documentModel || documentModel.family !== board) return '';
    const asked = String(params.get(place) || '').toUpperCase();
    return /^[A-Z0-9]{1,4}(-[A-Z0-9]{1,3})?$/.test(asked) ? asked : '';
  }
  function baseRows(direction) {
    let rows = direction === 'arrivals' ? arrivalRows : flightRows;
    // a gate TV shows the flights of its own gate, a belt TV the arrivals
    // of its belt (its line in the list: 4, 04 or Gate 4 are one gate)
    const gate = ownPlace('gids', 'gate'), belt = ownPlace('bids', 'belt');
    if (gate && direction !== 'arrivals') rows = rows.filter(function (flight) { return StudioData.samePlace(flight.gate, gate); });
    if (belt && direction === 'arrivals') rows = rows.filter(function (flight) { return StudioData.samePlace(flight.belt, belt); });
    // and keeps them as the boards keep them: by time, the gone ones off
    const family = documentModel && documentModel.family;
    // (v24278: a check-in screen too lists flights still to leave)
    const kind = (family === 'gids' || family === 'checkin') && direction !== 'arrivals' ? 'gate' : family === 'bids' && direction === 'arrivals' ? 'belt' : 'board';
    rows = StudioData.tvRows(rows, kind, sharedNow(Date.now()));
    const comingIn = StudioData.boardList(direction === 'arrivals' ? [] : arrivalRows), goingOut = StudioData.boardList(direction === 'arrivals' ? [] : flightRows);
    if (flightRowsLoaded) return rows.map(function (flight) {
      const location = direction === 'arrivals' ? (flight.belt || '—') : (flight.gate || flight.belt || '—');
      // v24307 - with what the pieces of the flight need, out of sight on the row
      return StudioData.withFacts([flight.flight, flight.city + (flight.airport ? ' (' + flight.airport + ')' : ''), location, flight.time, flight.status], flight, comingIn, goingOut);
    });
    return [];
  }
  // v24307 - what the rules and the pieces of one flight are read with: the
  // rows, the airport, and the clock of the flights (js/flight-status.js, the
  // one the statuses turn by), on a screen that is on.
  // v24321 - WHICH PART OF THE LIST IS ON THIS TV, { at, of } from the left: it
  // stands in a row of TVs with one list (its line says so, `part`). Kept here
  // for a start without the internet; null for a TV of its own.
  const PART_KEY = 'oc_screen_part';
  function partNow() {
    if (!tvMode || emergencyOn()) return null;
    let part = tvLine && !tvLine.provisional ? tvLine.part : null;
    if (!tvLine || tvLine.provisional) {
      try { const kept = JSON.parse(localStorage.getItem(PART_KEY) || 'null'); if (kept && kept.id === tvScreen && kept.design === liveDesign) part = kept; } catch (error) {}
    }
    const at = part && Number(part.at), of = part && Number(part.of);
    return Number.isInteger(at) && Number.isInteger(of) && of > 1 && at > 0 && at <= of ? { at: at, of: of } : null;
  }
  // The brain did not say which TVs of the row are on (part.unsure: all of them
  // are counted then): what it said last stays, for ten minutes at most.
  let partSaid = null;
  function surePart(line) {
    if (line.emergency) return;
    if (!line.part || !line.part.unsure) { partSaid = { design: line.design, part: line.part, t: Date.now() }; return; }
    let last = partSaid && Date.now() - partSaid.t < 600000 ? partSaid : null;
    if (!partSaid) try { const kept = JSON.parse(localStorage.getItem(PART_KEY) || 'null'); if (kept && kept.id === tvScreen) last = { design: kept.design, part: kept }; } catch (error) {}
    if (last && last.design === line.design) line.part = last.part;
  }
  function keepPart(line) {
    try {
      if (line.part && !line.emergency) localStorage.setItem(PART_KEY, JSON.stringify({ id: tvScreen, design: line.design, at: line.part.at, of: line.part.of }));
      else if (!line.emergency) localStorage.removeItem(PART_KEY);
    } catch (error) {}
  }

  // the clock of the airport's brain, one for all its TVs
  function sharedNow(nowMs) {
    const clock = window.FidsStatus && typeof window.FidsStatus.now === 'function' ? window.FidsStatus.now() : nowMs;
    return Number.isFinite(clock) ? clock : nowMs;
  }
  function flightContext(rows, nowMs) {
    const at = sharedNow(nowMs);
    return { family: documentModel.family, airport: documentModel.airport, rows: rows, nowMs: nowMs, flightNowMs: at, live: true, rowsPending: !flightRowsLoaded, feedDown: flightsDown,
      listsRead: { departures: readLately('departures'), arrivals: readLately('arrivals') }, part: partNow(),
      // v24308 - the photo of a city by day or after dark, the flights that
      // left this gate for another, and the languages the band says it in
      darkAt: function (code) { return StudioData.darkAt(code, at); }, gateMoves: movesAt(at), turns: languagesShown() };
  }

  // v24308 - THE GATE CHANGES OF A GATE SCREEN MADE FROM PIECES, by the rules
  // and the memory of the gate boards (js/studio-flight.js watchGates and
  // movedFrom): looked for each time the departures were read, and shown while
  // the flight that left this gate is still to go.
  function watchMoves() {
    const rules = window.OrionStudioFlight;
    if (!rules || !documentModel || !Render.saysAlways(documentModel)) return;
    try { rules.watchGates(StudioData.boardList(flightRows)(), airport.iata, StudioData.hoursAhead(flightRows, arrivalRows)); } catch (error) {}
  }
  function movesAt(nowMs) {
    const rules = window.OrionStudioFlight, gate = ownPlace('gids', 'gate');
    if (!rules || !gate || !flightRowsLoaded || !Render.saysAlways(documentModel)) return [];
    try {
      return rules.movedFrom(gate, StudioData.boardList(flightRows), nowMs, StudioData.samePlace).map(function (move) {
        const flight = flightRows.find(function (row) { return row._facts && row._facts.flight === move.f.flight && row._facts._sortTs === move.f._sortTs; });
        return flight ? { flight: flight.flight, city: StudioData.withFacts([], flight).facts.city, to: move.to, at: move.at } : null;
      }).filter(Boolean);
    } catch (error) { return []; }
  }

  // WHEN EACH LIST WAS LAST READ WELL. A look for "no flight" is for a list
  // that says so. A list that cannot be read answers with nothing too, or with
  // the last good one, whose flights go one by one, and the router throws for
  // neither: it keeps a record of each list (feed-router.js fidsFeedStatus),
  // from which the boards say "Live data unavailable". Its five minutes are
  // ours: a miss or two change nothing on the wall.
  const LIST_GOOD_MS = 5 * 60000;
  const listReadAt = { departures: 0, arrivals: 0 };
  function noteList(direction) {
    const health = typeof window.fidsFeedStatus === 'function' ? window.fidsFeedStatus(airport.iata, direction === 'arrivals' ? 'arr' : 'dep') : null;
    if (health && health.state === 'unavailable') return;
    const at = health && health.asOf || Date.now();
    if (at > listReadAt[direction]) listReadAt[direction] = at;
  }
  function readLately(direction) { return Date.now() - listReadAt[direction] < LIST_GOOD_MS; }

  // the languages the canvas turns through: the TV's own (its line in the
  // Screens list), else the design's, else those of the airport (its record,
  // as a board reads them), French first at a Quebec airport
  function languagesShown() {
    return tvLanguages && tvLanguages.length ? BoardStrings.frenchFirst(tvLanguages, airport.iata) : Render.languagesOf(documentModel, airport.iata);
  }

  // v24277 — A CHECK-IN SCREEN SPEAKS TWO LANGUAGES AT A TIME, as the boards
  // do. With more than two, pairs take turns; every other kind shows one.
  function languageTurns() {
    const list = languagesShown();
    if (readyRed() && list.length === 2) return [[list[0]]];   // (v24318: both are on it)
    if (documentModel.family !== 'checkin') return list.map(function (code) { return [code]; });
    if (fixedLanguage) return [[fixedLanguage]];
    const turns = [];
    for (let at = 0; at < list.length; at += 2) turns.push(list.slice(at, at + 2));
    return turns;
  }
  function activeLanguages() {
    const turns = languageTurns();
    return turns[languageIndex % turns.length];
  }
  function activeLanguage() {
    return fixedLanguage || activeLanguages()[0];
  }
  // ── A TV HUNG ON ITS SIDE (v24278) ───────────────────────────────────────
  // Its line in the Screens list may say that its picture is turned (90 to the
  // right, 270 to the left), and a check-in screen turns as the boards do
  // (fids.html, css/display-overrides.css html.fids-rot90): drawn upright, then
  // painted on its side. As there, ?rot= or ?orient= in the address decides
  // before the line, and before the line is read the choices this browser kept
  // for the TV stand. "up" is a TV that turns its own picture: its window is
  // upright already, and an upright window is never turned a second time.
  function turnedBy() {
    if (!emergencyOn() && (!documentModel || documentModel.family !== 'checkin') || window.innerHeight > window.innerWidth) return '';
    const hung = emergencyOn() ? ownOf(tvLine) : {};
    let turned = params.get('rot') || hung.rot || '';
    if (!turned && !params.get('orient') && !hung.orient && tvMode) {
      let own = tvLine && !tvLine.provisional ? tvLine.choices : null;
      if (!tvLine || tvLine.provisional) {
        try {
          const kept = JSON.parse(localStorage.getItem('oc_screen_choices') || 'null');
          if (kept && kept.id === tvScreen) own = kept.choices;
        } catch (error) {}
      }
      turned = own && own.turned || '';
    }
    return turned === '90' || turned === '270' ? turned : '';
  }
  // A check-in screen fills the TV it is on: its canvas takes the shape of
  // the screen, 16:10 or upright, as a board does. The design is not changed.
  function canvasShown(turned) {
    const canvas = documentModel.canvas;
    const ratio = turned ? window.innerHeight / window.innerWidth : window.innerWidth / window.innerHeight;
    if (documentModel.family !== 'checkin' && !readyRed() || !(ratio >= 0.5 && ratio <= 2.4)) return canvas;
    const width = ratio < 1 ? 1080 : 1920;
    return Object.assign({}, canvas, { width: width, height: Math.round(width / ratio) });
  }

  function nextLanguageLabel() {
    if (fixedLanguage) return '';
    const turns = languageTurns();
    if (turns.length < 2) return '';
    // the next language's code alone: the footer chip is on the passenger
    // screen, and 'FR in 12s' was English whatever was showing
    return turns[(languageIndex + 1) % turns.length][0].toUpperCase();
  }

  // v24238 — the page of each table and the picture of each ad as last
  // drawn, in the state then on screen (Render.turnOf): the clock below draws
  // again only when one of them changes
  let sceneDrawn = 'default';
  let turnsDrawn = '';
  let partsOn = {};   // since when each part is on the screen (renderFrame)
  function turnsAt(scene, rows, nowMs) {
    const context = Object.assign(flightContext(rows, nowMs), { scene: scene });
    return Render.effectiveModules(documentModel, scene).map(function (module) { return Render.turnOf(module, context); }).join('|') + '|' + Render.alwaysTurn(documentModel, context) +
      // (v24321: TVs side by side move their rows up in the same second)
      (context.part ? JSON.stringify([rows.departures, rows.arrivals]) : '');
  }

  function followsFlight() {
    return (documentModel.scenes || []).some(function (scene) { return !!scene.rule && scene.rule.kind === 'data' && /^(gate|belt)-/.test(scene.rule.condition); });
  }

  // What does not fit its box is made smaller, never cut (studio-render.js).
  // It compares boxes as they stand on the page, so a picture on its side is
  // measured upright and put back: nothing is painted in between.
  function fitFrame(frame) {
    const turn = frame && frame.style && frame.style.transform || '';
    if (turn) frame.style.transform = 'none';
    Render.fitText(frame);
    if (turn) frame.style.transform = turn;
  }

  // The countdown of 31 December on the band of a check-in screen, and the turn
  // of the year (studio-render.js, NEW YEAR): looked at as each second begins,
  // on those two days only.
  let yearTimer = 0;
  function followYear() {
    if (yearTimer || !documentModel || documentModel.family !== 'checkin' || !Render.newYear(documentModel.airport, Date.now())) return;
    yearTimer = setTimeout(function () {
      yearTimer = 0;
      if (!documentModel || leaving) return;
      if (Render.newYearTick($('#playerFrame'), { airport: documentModel.airport, nowMs: Date.now() })) drawFrame();
      followYear();
    }, 1020 - Date.now() % 1000);
  }

  // v24307 - WHETHER THE DESIGN SAYS WHAT ITS FLIGHT DOES AT THE GATE: when it
  // boards, how long that is still, its status, or a look that follows it. The
  // aircraft decides that time, and is looked for on such a screen only: every
  // other design reads the lists as before.
  function followsBoarding() {
    // (v24308: a gate screen made from pieces says a final call by itself)
    return !!documentModel && (Render.saysAlways(documentModel) || (documentModel.scenes || []).some(function (scene) { return !!scene.rule && scene.rule.kind === 'data' && /^gate-/.test(scene.rule.condition); }) ||
      documentModel.modules.some(function (module) { return module.type === 'flight-piece' && ['status', 'boarding', 'countdown'].concat(Schema.GATE_FACTS).indexOf((module.props || {}).shows) !== -1; }));
  }
  // The type of the aircraft of the flight of the screen, where no list names
  // it (js/studio-flight.js, THE AIRCRAFT NO LIST NAMES): asked as the gate
  // board asks, and the screen drawn again with the answer. No answer is one
  // too: the boarding time is then the one the gate board counts without it.
  function askAircraft(rows) {
    const rules = window.OrionStudioFlight, row = rows.departures[0];
    const flight = rules && row && followsBoarding() ? row.facts.board : null;
    const address = flight ? rules.typeToAsk(flight, airport.iata) : '';
    if (!address) return;
    fetch(address, { cache: 'no-store' }).then(function (response) { return response.ok ? response.json() : null; }).then(function (answer) {
      rules.typeSaid(flight, answer && answer.type || '');
    }, function () { rules.typeSaid(flight, ''); }).then(drawFrame);
  }

  // v24307 - the weather of a piece is that of the place its flight goes to:
  // the next flight has come up, and its place is read at once
  function followPlace(rows) {
    const code = wantsPlace(['flight-piece']) ? placeCode(rows.departures[0]) : placeAsked;
    if (code === placeAsked) return;
    placeAsked = code;
    refreshWeather().then(drawFrame);
  }
  // (and a flight that came into the list has its weather too)
  let placesKnown = '';
  function followPlaces() {
    const now = rowPlaces().join();
    if (now === placesKnown) return;
    placesKnown = now; readPlaces();
  }
  function renderFrame() {
    if (!documentModel) return;
    if (readyRed()) documentModel = redDocument();   // (the languages of the airport, once its record is in)
    const frame = $('#playerFrame');
    const language = Schema.LANGUAGES.find(function (item) { return item.code === activeLanguage(); }) || Schema.LANGUAGES[0];
    const clock = clockNow(language.code);
    const rows = { departures: baseRows('departures'), arrivals: baseRows('arrivals') };
    const nowMs = Date.now();
    const seen = flightContext(rows, nowMs);
    const scene = Render.evaluateStateRules(documentModel, Object.assign({ clock: clock }, seen));
    sceneDrawn = scene;
    turnsDrawn = turnsAt(scene, rows, nowMs);
    const turned = turnedBy();
    const canvas = canvasShown(turned);
    const ratio = canvas.width / canvas.height;
    frame.hidden = false;
    $('#playerSetup').hidden = true;
    frame.dataset.direction = language.direction;
    // v23995 — the canvas is in one language at a time: say which, and its
    // direction, so Japanese, Chinese and Arabic take their own fonts and
    // Arabic reads right to left (the frame sat under the page's lang="en")
    try { BoardStrings.setLang(frame, language.code); } catch (eL) {}
    frame.style.aspectRatio = canvas.width + ' / ' + canvas.height;
    frame.style.width = turned ? 'min(100vh, calc(100vw * ' + ratio.toFixed(4) + '))' : 'min(100vw, calc(100vh * ' + ratio.toFixed(4) + '))';
    frame.style.position = turned ? 'absolute' : '';
    frame.style.left = frame.style.top = turned ? '50%' : '';
    frame.style.transform = turned ? 'translate(-50%, -50%) rotate(' + (turned === '90' ? 90 : -90) + 'deg)' : '';
    // v24237 — the canvas's own width in design pixels: every module is
    // sized in them (css/studio-modules.css --dp), so a 1920-wide TV draws
    // the type of the boards, whatever size the editor showed it at
    if (typeof frame.style.setProperty === 'function') frame.style.setProperty('--canvas-w', String(canvas.width));
    partsOn = Render.partsSince(partsOn, documentModel, scene, nowMs);
    frame.innerHTML = Render.canvasHTML(documentModel, {
      // since when each part is on: how it comes on is drawn once
      since: partsOn,
      airport: documentModel.airport,
      family: documentModel.family,
      canvas: canvas,
      language: language.code,
      languages: activeLanguages(),
      turns: languagesShown(),
      direction: language.direction,
      scene: scene,
      clock: clock,
      weather: underSky(weatherNow),
      // on a TV, the weather where its next flight goes (destination-weather)
      destinationWeather: underSky(destinationWeather),
      destinationWeatherOf: destinationWeatherOf,
      weatherOf: weatherOf,
      gate: ownPlace('gids', 'gate'),
      belt: ownPlace('bids', 'belt'),
      flightNowMs: seen.flightNowMs,
      part: seen.part,
      live: true,
      feedDown: flightsDown,
      // v24278 — the rows have not come in yet: a check-in screen then says
      // nothing of its flights, rather than that there are none
      rowsPending: !flightRowsLoaded,
      rows: rows,
      nextLanguage: nextLanguageLabel(),
      brandLogo: documentModel.brand && documentModel.brand.logo || '',
      // v24308 - the logo of the company of the screens (its server keeps it for
      // the airport, loadLiveDesign), and what flightContext reads for the photo
      // of the city and the band of a gate
      ownLogo: ownLogo,
      kit: airportKit,
      darkAt: seen.darkAt,
      gateMoves: seen.gateMoves,
      nowMs: nowMs,
      strictWords: true,
      selectedId: null,
      editing: false
    });
    fitFrame(frame);
    followYear();
    followPlace(rows);
    followPlaces();
    askAircraft(rows);
    // what it is and which version, for staff who look at it; never on a TV
    const badge = $('#playerBadge');
    badge.hidden = tvMode;
    // (at the other side where the name of who took a photo is in its corner)
    badge.className = 'player-badge' + (!tvMode && frame.innerHTML.indexOf('fx-photo-credit') !== -1 ? ' is-left' : '');
    badge.innerHTML = '<i></i><b>' + Render.escapeHTML(documentModel.name) + '</b> ' +
      Render.escapeHTML('v' + documentVersion + ' · ' + documentModel.airport.iata);
  }

  function ensurePilotRouter() {
    if (typeof window.adbFetch === 'function') return Promise.resolve(window.adbFetch);
    if (pilotRouterPromise) return pilotRouterPromise;
    window.AP = window.AP || {};
    // the airport's zone, as the published design carries it (the server
    // stores each design with its airport's zone, the boards' AP)
    window.AP[airport.iata] = window.AP[airport.iata] || { tz: airport.timezone || 'UTC' };
    // the step of the boards that adds the aircraft to the rows of Moncton, by
    // the name the router calls it: for a screen that needs it (followsBoarding)
    window._yqmCacheAircraftMerge = window._yqmCacheAircraftMerge || async function (list, direction, icao) {
      if (window.OrionStudioFlight && followsBoarding()) await window.OrionStudioFlight.aircraftMerge(list, direction, icao);
    };
    // The code list and the name words of the boards (shared-names.js): the
    // live list keeps off what they keep off (studio-data.js
    // rowOffEveryScreen). The page loads the file before the renderer
    // (studio/player.html), which names the airlines of the rows from it;
    // this asks for it again with the router only if that copy did not
    // arrive, and the router is handed over once the lists are in or could
    // not be had: a list that cannot be loaded takes nothing off, and the row
    // rule of the router still does.
    const namesReady = new Promise(function (done) {
      if (window.FIDS_SHARED_OFF_BOARD) { done(); return; }
      const names = document.createElement('script');
      names.src = '../js/shared-names.js?v=24335';
      names.async = true;
      names.addEventListener('load', function () { done(); });
      names.addEventListener('error', function () { done(); });
      document.head.appendChild(names);
    });
    pilotRouterPromise = new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      script.src = '../js/feed-router.js?v=24335';
      script.async = true;
      script.addEventListener('load', function () {
        if (typeof window.adbFetch === 'function') namesReady.then(function () { resolve(window.adbFetch); });
        else reject(new Error('The shared airport flight router did not start.'));
      });
      script.addEventListener('error', function () { reject(new Error('The shared airport flight router could not be loaded.')); });
      document.head.appendChild(script);
    });
    return pilotRouterPromise;
  }

  // v24292 - the rows of both directions, their status read again at the
  // clock of the brain (studio-data.js restatus); a page with an older
  // studio-data.js has no restatus, and its rows stay as they were read
  function restatusRows() {
    try {
      if (typeof StudioData.restatus !== 'function') return 0;
      return StudioData.restatus(flightRows) + StudioData.restatus(arrivalRows);
    } catch (error) { return 0; }
  }

  // A frame that fails to draw on a TV is a broken design: the TV goes to
  // its normal board (the Studio and a staff look show what they can).
  function drawFrame() {
    try { renderFrame(); }
    catch (error) {
      if (emergencyOn() && !readyRed()) { showRed(); drawFrame(); return; }
      if (tvMode) { toBoard(tvLine, true); return; }
      throw error;
    }
  }

  function boardAddress(line) {
    // the normal board of a check-in TV is the departures of its airport
    // (the same page as fids-core.js _fidsScreenBoardPage)
    // v24285 - and the planes map of an air traffic TV is traffic.html
    const page = line.board === 'fids' || line.board === 'checkin' ? 'fids.html' : line.board === 'bids' ? 'bids.html' : line.board === 'traffic' ? 'traffic.html' : 'gids.html';
    let address = '/' + page + '?ap=' + encodeURIComponent(line.airport) + '&screen=' + encodeURIComponent(tvScreen);
    if (line.gate) address += '&gate=' + encodeURIComponent(line.gate);
    if (line.belt && line.board === 'bids') address += '&belt=' + encodeURIComponent(line.belt);
    // a design made on the real board (boardDesign) is played by the
    // board page itself, which reads it by the id in its address
    // (js/board-design.js; the same address as screen.html boardUrl)
    if (/^[A-Za-z0-9_-]{3,64}$/.test(String(line.boardDesign || ''))) address += '&design=' + encodeURIComponent(line.boardDesign);
    return address;
  }

  // Leaves for where the line says: its board (with its own choices kept
  // for it, as screen.html keeps them), another design, or the pairing page.
  // back: the emergency screen was on until now
  function toBoard(line, failed, back) {
    if (leaving || !tvMode) return;
    leaving = true;
    try {
      if (failed) localStorage.setItem(OFF_KEY, JSON.stringify({ id: tvScreen, design: liveDesign, at: Date.now() }));
      // the TV's own choices, from its line as the server has it (never the
      // address's stand-in, which carries none: the board keeps its own)
      if (line && line.claimed && !line.provisional) {
        const own = line.choices && typeof line.choices === 'object' && !Array.isArray(line.choices) ? line.choices : {};
        localStorage.setItem('oc_screen_choices', JSON.stringify({ id: tvScreen, choices: own, at: Date.now() }));
      }
    } catch (error) {}
    const address = line && line.claimed && line.airport && line.board ? boardAddress(line) : '';
    location.replace(address && back ? asBefore(address, line) : address || '/screen.html');
  }

  // An answer, { missing } when the server says there is nothing there (404,
  // or 400 for an address it cannot read), or null for no answer: offline,
  // or a server that could not answer just now (5xx, 429), which is no
  // reason to leave a design that plays.
  function readJson(address) {
    return fetch(address + (address.indexOf('?') === -1 ? '?' : '&') + '_oc=' + Date.now(), { cache: 'no-store' })
      .then(function (response) {
        if (response.ok) return response.json().catch(function () { return null; });
        return response.status === 404 || response.status === 400 ? { missing: response.status } : null;
      }, function () { return null; });
  }

  // The TV's line: null when it could not be read (offline: stay as it is).
  // seen: the version of the screens the brain has told, or 'now' as the page
  // starts, so that the line is not read from a moment before it
  function followLine(seen) {
    return readJson(API + '/api/screens/' + tvScreen + (seen ? '?v=' + seen : '')).then(function (line) {
      if (!line || typeof line !== 'object' || line.missing) return null;
      if (line.claimed === false) { toBoard(null, false); return null; }
      const back = emergencyOn() && !line.emergency;
      if (line.emergency && !emergencyOn()) keepOwn(line);
      surePart(line);
      tvLine = line;
      keepPart(line);
      // v24319 - its hours, when it stays here (none while the emergency screen is on)
      if (window.OrionScreenHours) window.OrionScreenHours.take(line);
      const langs = line.choices && Array.isArray(line.choices.langs) ? line.choices.langs.filter(function (code) { return BoardStrings.isLang(code); }) : [];
      tvLanguages = langs.length ? langs : null;
      // a design made on the real board is never played here: straight to the
      // board, also when it has the id this page was opened with
      const onBoard = !!line.boardDesign;
      const moved = onBoard || !line.design || line.design !== liveDesign || String(line.airport || '').toUpperCase() !== airport.iata;
      if (moved) {
        if (line.design && line.airport && !onBoard) {
          leaving = true;
          let next = '/studio/player.html?ap=' + encodeURIComponent(line.airport) + '&screen=' + encodeURIComponent(tvScreen) + '&design=' + encodeURIComponent(line.design);
          if (TV_BOARD_RE.test(line.board || '')) next += '&board=' + encodeURIComponent(line.board);
          if (line.gate) next += '&gate=' + encodeURIComponent(line.gate);
          if (line.belt && line.board === 'bids') next += '&belt=' + encodeURIComponent(line.belt);
          if (line.emergency) next += '&emergency=1';
          location.replace(back ? asBefore(next, line) : next);
        } else toBoard(line, false, back);
        return null;
      }
      return line;
    });
  }

  // The published design, from the server. A design that is gone, or that
  // the schema cannot read, or is not for this kind of screen, is broken.
  function loadLiveDesign() {
    // v24318 — the ready red screen asks nothing; and while the emergency
    // screen is on, what cannot be played gives way to it
    if (liveDesign === Render.EMERGENCY_ID) {
      if (!tvMode || readyRed()) return Promise.resolve(false);
      showRed();
      return Promise.resolve(true);
    }
    return readLiveDesign().then(function (fresh) {
      if (documentModel || !emergencyOn() || leaving) return fresh;
      showRed();
      return true;
    });
  }
  function readLiveDesign() {
    // the version it plays: the server answers { same } without the design
    const have = documentModel && documentVersion ? '?have=' + documentVersion : '';
    return readJson(API + '/api/studio/live/' + encodeURIComponent(airport.iata) + '/' + encodeURIComponent(liveDesign) + have).then(function (answer) {
      if (!answer) { setupWhy = 'offline'; return false; }          // offline: keep what is on screen
      // v24308 - the logo of the company comes with every answer, that of the
      // same version too: it is not in the design, so a new one has no new
      // version. An answer without it (the server could not read it) says
      // nothing, and the TV keeps the one it has.
      const wore = ownLogo + JSON.stringify(airportKit);
      if (typeof answer.logo === 'string') ownLogo = Render.safePicture(answer.logo) ? answer.logo : '';
      if (answer.kit && typeof answer.kit === 'object') airportKit = Render.kitOf(answer.kit);
      if (answer.same && documentModel && answer.version === documentVersion) return ownLogo + JSON.stringify(airportKit) !== wore;
      setupWhy = answer.missing || !answer.document ? 'missing' : Schema.isRetired(answer.document.family) ? 'retired' : '';
      if (answer.missing || !answer.document) { if (tvMode && !emergencyOn()) toBoard(tvLine, true); return false; }
      // v24278: a design made on a real board is played by that board, and
      // nothing of it is drawn here. A TV whose line could not be read goes
      // there by what the design says; one whose line was read and does not say
      // so would be sent back here by the board, so it keeps its normal board.
      const family = answer.document.base === 'board' && /^(fids|gids|bids)$/.test(answer.document.family) ? answer.document.family : '';
      if (family) {
        if (emergencyOn()) return false;
        if (!tvMode) location.replace('/' + family + '.html?ap=' + encodeURIComponent(airport.iata) + '&design=' + encodeURIComponent(liveDesign));
        else if (tvLine && (!tvLine.provisional || tvLine.board !== family)) toBoard(tvLine, true);
        else toBoard(Object.assign({ provisional: true, claimed: true, airport: airport.iata, board: family }, tvLine, { boardDesign: liveDesign }), false);
        return false;
      }
      let next = null, validation = { valid: false };
      try {
        next = Schema.normalizeDocument(answer.document);
        validation = Schema.validateDocument(next);
      } catch (error) { next = null; }
      const fits = !!next && (emergencyOn() || !tvLine || !tvLine.board || next.family === tvLine.board);
      if (!validation.valid || !fits) { if (tvMode && !emergencyOn()) toBoard(tvLine, true); return false; }
      if (next.airport && next.airport.timezone) airport.timezone = next.airport.timezone;
      documentModel = next;
      documentVersion = answer.version || 1;
      return true;
    });
  }

  // A docked airport takes its registered screens to the tour, as the
  // boards do (fids-core.js _fidsDockedSelfCheck); the tour brings the TV
  // back here once the airport is out of the dock (rotate.html checkHome).
  function checkDock() {
    if (!tvMode || window.self !== window.top || emergencyOn()) return;
    readJson(API + '/api/dry-dock').then(function (dock) {
      if (!dock || !Array.isArray(dock.docked)) return;
      const off = dock.docked.concat(Array.isArray(dock.auto) ? dock.auto : []).map(function (code) { return String(code || '').toUpperCase(); });
      if (off.indexOf(airport.iata) === -1 || leaving) return;
      leaving = true;
      location.replace('/rotate?tour=1&screen=' + encodeURIComponent(tvScreen));
    });
  }

  // The live rows of the airport, through the router the boards use. No
  // samples: rows that cannot be read keep the last good ones.
  async function refreshLiveData() {
    if (!dataAdapter || dataAdapter.id !== 'operational-read-only') {
      let routerFetch = null;
      try { routerFetch = await ensurePilotRouter(); } catch (error) {}
      if (!routerFetch) { if (tvMode && !emergencyOn()) toBoard(tvLine, true); return; }
      dataAdapter = StudioData.operationalReadOnlyAdapter(routerFetch, airport);
    }
    let failed = 0;
    const was = flightRows;
    try { flightRows = await dataAdapter.flights('departures'); noteList('departures'); } catch (error) { failed += 1; }
    try { arrivalRows = await dataAdapter.flights('arrivals'); noteList('arrivals'); } catch (error) { failed += 1; }
    if (flightRows !== was) watchMoves();   // (v24308: read well, just now)
    // no rows because the feed could not be read says so (feedUnavailable)
    flightsDown = failed > 0 && !flightRows.length && !arrivalRows.length;
    flightRowsLoaded = true;
    await refreshWeather();
    drawFrame();
  }

  // ── WEATHER ON A TV ─────────────────────────────────────────────────────
  // MET Norway's reading through the site's /wxcurrent, as the boards ask it
  // (fids-core.js _fetchMetWx): the airport's own, and the one where the
  // gate's next flight goes. Each place is asked at most every half hour
  // (WX_MS, the boards' TOMORROW_TTL), five minutes after a miss; a reading
  // that could not be had keeps the last one. A place with no coordinates
  // (js/airport-coords.js, the boards' table) has no reading.
  function placeOf(code) {
    const table = window.AIRPORT_COORDS;
    const at = table && Object.prototype.hasOwnProperty.call(table, code) ? table[code] : null;
    if (!at) return null;
    const lat = Number(at.lat != null ? at.lat : at[0]);
    const lon = Number(at.lon != null ? at.lon : at[1]);
    return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : null;
  }

  function weatherFor(code) {
    const key = String(code || '').toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(key)) return Promise.resolve(null);
    const kept = weatherAt[key];
    if (kept && Date.now() < kept.next) return Promise.resolve(kept.reading);
    const place = placeOf(key);
    if (!place) { weatherAt[key] = { reading: null, next: Date.now() + WX_MS }; return Promise.resolve(null); }
    const unit = BoardStrings.tempUnit ? BoardStrings.tempUnit('', airport.timezone) : 'C';
    return fetch('/wxcurrent?location=' + place[0] + ',' + place[1]).then(function (response) {
      return response.ok ? response.json() : null;
    }).then(function (answer) {
      const reading = StudioData.metWeather(answer, unit);
      if (reading) reading.place = place;
      weatherAt[key] = reading ? { reading: reading, next: Date.now() + WX_MS } : { reading: kept ? kept.reading : null, next: Date.now() + WX_RETRY_MS };
      return weatherAt[key].reading;
    }, function () {
      weatherAt[key] = { reading: kept ? kept.reading : null, next: Date.now() + WX_RETRY_MS };
      return weatherAt[key].reading;
    });
  }

  // v24237 — the icon of the sky takes its night form (a moon, not a sun)
  // when the sun is down where the reading is, at the moment it is drawn,
  // as the boards' weather card does (fids-core.js _wxAnimIcon)
  function underSky(reading) {
    if (!reading || !Array.isArray(reading.place)) return reading;
    return Object.assign({}, reading, { night: StudioData.sunDown(reading.place[0], reading.place[1], Date.now()) });
  }

  // v24335 - the weather of each place in a list whose rows show it, as far as it
  // has been read (weatherAt)
  function weatherOf(code) { const its = Object.prototype.hasOwnProperty.call(weatherAt, code) ? weatherAt[code] : null; return underSky(its && its.reading || null); }
  function rowPlaces() {
    const shows = function (type, row) { const its = Schema.rowOf(type, row); return !!its && its.parts.some(function (part) { return part.shows === 'weather'; }); }, out = [];
    documentModel.modules.forEach(function (module) {
      const rows = [(module.props || {}).row].concat((documentModel.scenes || []).map(function (scene) { return (((scene.overrides || {})[module.id] || {}).props || {}).row; }));
      if (!rows.some(function (row) { return shows(module.type, row); })) return;
      const side = module.type === 'claim-table' ? 'arrivals' : module.type === 'flight-table' ? module.props.direction || (documentModel.family === 'bids' ? 'arrivals' : 'departures') : 'departures';
      baseRows(side).forEach(function (row) { const code = placeCode(row); if (code && out.indexOf(code) === -1) out.push(code); });
    });
    return out.slice(0, 80);
  }
  // (four at a time, and only what is not known or has become old)
  let placesAsked = null;
  function readPlaces() {
    const due = placesAsked ? [] : rowPlaces().filter(function (code) { return !weatherAt[code] || Date.now() >= weatherAt[code].next; });
    if (!due.length) return;
    const next = function () { const code = due.shift(); return code ? weatherFor(code).then(next) : null; };
    // (and once more for a flight that came while they were asked: what is known is not asked again)
    placesAsked = Promise.all([1, 2, 3, 4].map(next)).then(function () { placesAsked = null; placesKnown = ''; drawFrame(); });
  }

  async function refreshWeather() {
    if (!documentModel) return;
    readPlaces();
    // the airport's own: the weather strip, and {weather.temp} in any words
    weatherNow = await weatherFor(airport.iata);
    if (wantsPlace(['destination-weather', 'flight-piece'])) {
      const code = placeAsked = placeCode(baseRows('departures')[0]);
      const reading = code ? await weatherFor(code) : null;
      if (placeAsked === code) { destinationWeather = reading; destinationWeatherOf = code; }
    }
  }
  // whether the design shows the weather where its flight goes: the card of
  // the ready gate screen, or the piece of it
  function wantsPlace(types) {
    return types.some(function (type) { return documentModel.modules.some(function (module) { return module.type === type && (type !== 'flight-piece' || (module.props || {}).shows === 'weather' && module.props.here !== true); }); });
  }
  function placeCode(row) { return row && (String(row[1]).match(/\(([A-Z0-9]{3,4})\)$/) || [])[1] || ''; }

  // v24290 - THE BRAIN OF THE AIRPORT (js/brain-ask.js): asked every 15
  // seconds, and a new version of the flight lists of the airport reads them
  // again at once (at most every 30 seconds). The read every 60 seconds below
  // stays as it was; an ask that fails changes nothing.
  let brainAsker = null;
  function startBrain() {
    const brain = window.ocBrain;
    if (brainAsker || !brain || typeof brain.createBrainAsker !== 'function' || !airport || !airport.iata) return;
    brainAsker = brain.createBrainAsker({
      base: API,
      airport: function () { return airport.iata; },
      // v24318 - and of the lines of the TVs: another design, the emergency
      // screen on or off, within 20 seconds or so and not at the next look
      parts: tvMode ? ['flights', 'screens'] : ['flights'],
      gapMs: { flights: 30000 },
      followUp: { screens: true },
      catchUp: ['screens'],   // (what changed while this page was starting)
      onChange: {
        // (TVs side by side read at the same second, below, and never each at its own ask)
        flights: function () { if (!leaving && documentModel && !partNow()) refreshLiveData(); },
        screens: function () { if (!leaving) followLine(Number((brainAsker.state().known || {}).screens) || 0); }
      }
    }).start();
  }

  function checkBuild() {
    if (leaving || !BUILD) return;
    fetch(location.pathname, { cache: 'no-store' }).then(function (answer) { return answer.ok ? answer.text() : ''; }).then(function (page) {
      const there = BUILD_RE.exec(page);
      if (!there || there[1] === BUILD || leaving) return;
      leaving = true;
      location.reload();
    }).catch(function () {});
  }

  // v24319 - THE HOURS OF THIS TV (js/screen-hours.js): the flights it has to
  // show, its own ones (due, in that file, says which are still to be shown);
  // null when nobody knows (readLately). The gate is that of the feed: in the
  // rows of a screen a flight without one has its terminal there.
  function hoursFlights() {
    const family = documentModel && documentModel.family;
    if (!family || family !== 'bids' && !readLately('departures') || family !== 'checkin' && !readLately('arrivals')) return null;
    const gate = ownPlace('gids', 'gate'), belt = ownPlace('bids', 'belt');
    const none = window.OrionScreenHours.noPlace, facts = function (flight) { return flight._facts || { gate: flight.gate }; };
    const mine = function (flight) { return (!gate || none(facts(flight).gate) || StudioData.samePlace(facts(flight).gate, gate)) && (!belt || none(flight.belt) || StudioData.samePlace(flight.belt, belt)); };
    return (family === 'bids' ? [] : flightRows).concat(family === 'checkin' ? [] : arrivalRows).filter(mine).map(function (flight) {
      const row = facts(flight);
      return { at: row._revTs || row._sortTs || flight.at || 0, sched: row._sortTs || 0, revised: !!row._revTs, status: flight.status, held: flight.held === true };
    });
  }

  function lookForDesign() { return loadLiveDesign().then(function (fresh) { if (fresh) drawFrame(); }); }
  async function startLive() {
    $('#playerSetup').hidden = true;
    if (tvMode && window.OrionScreenHours) window.OrionScreenHours.start({ zone: function () { return airport.timezone || ''; }, flights: hoursFlights, turned: turnedBy });
    if (tvMode) {
      // offline at the start: the design alone, and the line on the next turn
      await followLine('now');
      if (leaving) return;
    }
    const loaded = await loadLiveDesign();
    if (leaving) return;
    if (!loaded && !documentModel) {
      if (!tvMode) renderSetup();
      else setTimeout(function () { if (!documentModel) toBoard(tvLine, true); }, FOLLOW_MS);
      return;
    }
    drawFrame();
    await refreshLiveData();
    startBrain();
    setInterval(checkBuild, BUILD_MS);
    if (tvMode) {
      setInterval(function () { if (!leaving) followLine(brainAsker ? Number((brainAsker.state().known || {}).screens) || 0 : 0); }, FOLLOW_MS);
      setInterval(function () { if (!leaving && !partNow()) lookForDesign(); }, DESIGN_MS);
      setTimeout(checkDock, 8000);
      setInterval(checkDock, DOCK_MS);
    }
  }

  // the screen of a check-in design changed its shape, or the record of its
  // airport came in (studio-render.js airportRecord): that one is for every
  // screen with the logo of the airport on it (v24308)
  window.addEventListener('resize', function () {
    if (documentModel && (documentModel.family === 'checkin' || documentModel.modules.some(function (module) { return module.type === 'logo'; }))) drawFrame();
  });

  // v24292 - and first the status of each row read with the status rules,
  // read again at the clock of the brain (StudioData.restatus): a TV turns a
  // status at its time with no new read of the list
  setInterval(function () { if (documentModel) { restatusRows(); drawFrame(); } }, 20000);

  // A table's next page or an ad's next picture, within a second of its
  // time, drawn once (a weak TV stick is not asked to draw the same frame
  // again every tick); the modules are those of the state on screen.
  setInterval(function () {
    if (!documentModel) return;
    const rows = { departures: baseRows('departures'), arrivals: baseRows('arrivals') };
    // (v24307: a look that follows the flight comes on at its minute as well)
    if (turnsAt(sceneDrawn, rows, Date.now()) !== turnsDrawn || (followsFlight() || partNow()) && Render.evaluateStateRules(documentModel, Object.assign({ clock: clockNow(activeLanguage()) }, flightContext(rows, Date.now()))) !== sceneDrawn) drawFrame();
  }, 1000);

  let rotationCounter = 0;
  setInterval(function () {
    if (!documentModel || fixedLanguage) return;
    const turns = languageTurns().length, seconds = documentModel.languages.rotationSeconds || 12;
    if (turns < 2) return;
    rotationCounter += 1;
    // (TVs side by side with one list speak the same language at the same time)
    const together = partNow() ? Math.floor(sharedNow(Date.now()) / 1000 / seconds) % turns : -1;
    if (together === -1 ? rotationCounter < seconds : together === languageIndex) return;
    rotationCounter = 0;
    languageIndex = together === -1 ? (languageIndex + 1) % turns : together;
    drawFrame();
  }, 1000);

  setInterval(function () { if (documentModel && !partNow()) refreshLiveData(); }, 60000);
  // v24321 - TVs side by side read the flights at the same second, as each minute
  // of the clock they share begins: a flight with a new time goes from one TV to
  // another, and is not gone from the first before the other has it
  // An airport that refused one of them (Moncton does, now and then) leaves it the
  // list from before: that one asks once more soon, and not a minute later.
  let minuteRead = 0;
  function onceMore() {
    const old = typeof window.fidsFeedStatus === 'function' && ['dep', 'arr'].some(function (way) { const said = window.fidsFeedStatus(airport.iata, way); return !!said && (said.quiet || said.state !== 'live'); });
    if (old) setTimeout(function () { if (partNow() && !leaving) refreshLiveData(); }, 8000);
  }
  setInterval(function () {
    const minute = partNow() && documentModel ? Math.floor(sharedNow(Date.now()) / 60000) : 0;
    if (minute && minuteRead && minute !== minuteRead && !leaving) {
      refreshLiveData().then(onceMore);
      lookForDesign();   // (and a design that was changed, all of them at once)
    }
    minuteRead = minute;
  }, 1000);

  // the fonts of Japanese, Chinese and Arabic come in after the first draw
  // (and a language's own font when its turn first comes): what was fitted
  // with the fonts before them is fitted again
  try {
    const refit = function () { fitFrame($('#playerFrame')); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);
    if (document.fonts && typeof document.fonts.addEventListener === 'function') document.fonts.addEventListener('loadingdone', refit);
  } catch (error) {}

  if (liveDesign) startLive();
  else renderSetup();
})();
