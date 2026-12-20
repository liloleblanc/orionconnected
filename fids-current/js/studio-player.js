(function () {
  'use strict';

  const Schema = window.OrionStudioSchema;
  const Render = window.OrionStudioRender;
  const Airports = window.OrionStudioAirports;
  const StudioData = window.OrionStudioData;
  if (!Schema || !Render || !Airports || !StudioData) throw new Error('Display player dependencies did not load.');

  const PUBLISHED_KEY = 'orion_studio_published:v1';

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
  // minutes). On a TV the flights are the live rows of the airport only,
  // never the samples of the preview or the test flights of the editor, the
  // words are the design's own in each language (never one language for
  // all), and nothing of the operator is drawn. ?design= without ?screen= is
  // the same published design for staff to look at.
  const API = 'https://fids-proxy.n-leblanc1984.workers.dev';
  const SCREEN_RE = /^[A-HJ-NP-Z2-9]{6}$/;
  const DESIGN_RE = /^[A-Za-z0-9_-]{3,64}$/;
  const OFF_KEY = 'oc_screen_design_off';
  // v24278 — a TV can be a check-in screen too
  const TV_BOARD_RE = /^(fids|gids|bids|checkin)$/;
  const FOLLOW_MS = 30000;
  const DESIGN_MS = 60000;
  const DOCK_MS = 300000;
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
  // a staff preview finds what an older Studio kept under a site of ours,
  // as the Studio does (a TV reads the server, and moves nothing)
  if (!liveDesign) { try { Schema.adoptStrandedDesigns(localStorage, Airports.strandedLabel(location.hostname), airport); } catch (error) {} }
  const requestedDataMode = StudioData.runtimeMode(location.search);
  const directDocumentId = params.get('doc') || '';
  const fixedLanguage = params.get('lang') || '';

  const $ = function (selector) { return document.querySelector(selector); };

  let dataAdapter = StudioData.choose({ mode: 'preview', airport: airport });
  let dataHealth = { ok: true, source: 'preview', fallback: false };
  let pilotRouterPromise = null;
  let documentModel = null;
  let documentVersion = 0;
  let documentIsDraft = false;
  let displayName = '';
  let flightRows = [];
  let arrivalRows = [];
  let flightRowsLoaded = false;
  let weatherNow = null;
  let languageIndex = 0;
  let flightsDown = false;
  let destinationWeather = null;
  const weatherAt = {};
  // the TV's line as its address carries it (the board, its gate or belt):
  // where it goes when nothing could be read at the start, offline, rather
  // than the pairing page; the line read from the server replaces it
  let tvLine = tvMode && TV_BOARD_RE.test(params.get('board') || '') ? {
    provisional: true, claimed: true, airport: liveAirport.toUpperCase(), board: params.get('board'),
    gate: /^[A-Z]?[0-9]{1,3}[A-Z]?$/i.test(params.get('gate') || '') ? params.get('gate') : '',
    belt: /^[A-Z0-9]{1,3}(-[A-Z0-9]{1,3})?$/i.test(params.get('belt') || '') ? params.get('belt') : ''
  } : null;
  let tvLanguages = null;
  let leaving = false;

  function readStore(baseKey) {
    try { return JSON.parse(localStorage.getItem(Schema.airportStorageKey(baseKey, airport)) || '{}') || {}; }
    catch (error) { return {}; }
  }

  // A staff preview from this browser (?doc=): its published copy, else its
  // draft. A TV reads the server instead (?screen=, below).
  function resolveDocument() {
    const published = readStore(PUBLISHED_KEY);
    if (directDocumentId) {
      if (published[directDocumentId]) {
        const entry = published[directDocumentId];
        documentVersion = entry.version || 1;
        documentIsDraft = false;
        return Schema.normalizeDocument(entry.document);
      }
      const documents = readStore(Schema.STORAGE_KEY);
      if (documents[directDocumentId]) {
        documentIsDraft = true;
        documentVersion = 0;
        return Schema.normalizeDocument(documents[directDocumentId]);
      }
    }
    return null;
  }

  function renderSetup() {
    const published = readStore(PUBLISHED_KEY);
    const publishedIds = Object.keys(published);
    $('#playerFrame').hidden = true;
    $('#playerBadge').hidden = true;
    $('#playerSetup').hidden = false;
    $('#playerSetupCopy').textContent = liveDesign
      ? 'The design “' + liveDesign + '” is not published for ' + airport.iata + '. Publish it in the Studio, then reload.'
      : 'A TV plays a Studio design when its line in the Screens list names one (the Studio, Displays). Designs published from this browser can be looked at below.';
    $('#playerSetupList').innerHTML = publishedIds.map(function (documentId) {
      const entry = published[documentId];
      return '<a href="player.html?ap=' + encodeURIComponent(airport.iata) + '&doc=' + encodeURIComponent(documentId) + '">' + Render.escapeHTML(entry.document && entry.document.name || documentId) + '<small>v' + (entry.version || 1) + ' · direct document</small></a>';
    }).join('') || '<a href="index.html">Open the Studio →</a>';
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
      const parts = BoardStrings.time(now, lang, timezone, { clock24: true }).split(':');
      minutes = Number(parts[0]) * 60 + Number(parts[1]);
    } catch (error) {
      time = BoardStrings.time(shown, lang);
      date = BoardStrings.date(now, lang, { weekday: 'long', month: 'long', day: 'numeric' });
      minutes = now.getHours() * 60 + now.getMinutes();
    }
    return { time: time, time24: time24, date: date, minutes: minutes };
  }

  function baseRows(direction) {
    if (!liveDesign && direction !== 'arrivals' && documentModel && documentModel.data && Array.isArray(documentModel.data.flights) && documentModel.data.flights.length) {
      return documentModel.data.flights.map(function (flight) { return [flight.flight, flight.city, flight.gate, flight.time, flight.status]; });
    }
    let rows = direction === 'arrivals' ? arrivalRows : flightRows;
    if (liveDesign) {
      // a gate TV shows the flights of its own gate, a belt TV the arrivals
      // of its belt (its line in the list: 4, 04 or Gate 4 are one gate)
      const gate = tvLine && tvLine.board === 'gids' && tvLine.gate ? tvLine.gate : '';
      const belt = tvLine && tvLine.board === 'bids' && tvLine.belt ? tvLine.belt : '';
      if (gate && direction !== 'arrivals') rows = rows.filter(function (flight) { return StudioData.samePlace(flight.gate, gate); });
      if (belt && direction === 'arrivals') rows = rows.filter(function (flight) { return StudioData.samePlace(flight.belt, belt); });
      // and keeps them as the boards keep them: by time, the gone ones off
      const family = documentModel && documentModel.family;
      // (v24278: a check-in screen too lists flights still to leave)
      const kind = (family === 'gids' || family === 'checkin') && direction !== 'arrivals' ? 'gate' : family === 'bids' && direction === 'arrivals' ? 'belt' : 'board';
      rows = StudioData.tvRows(rows, kind, Date.now());
    }
    if (flightRowsLoaded) return rows.map(function (flight) {
      const location = direction === 'arrivals' ? (flight.belt || '—') : (flight.gate || flight.belt || '—');
      return [flight.flight, flight.city + (flight.airport ? ' (' + flight.airport + ')' : ''), location, flight.time, flight.status];
    });
    return [];
  }

  // the languages the canvas turns through: the TV's own (its line in the
  // Screens list), else the design's, French first at a Quebec airport
  function languagesShown() {
    const own = tvLanguages && tvLanguages.length ? tvLanguages : documentModel.languages.enabled;
    const list = own.length ? own : ['en'];
    return liveDesign ? BoardStrings.frenchFirst(list, airport.iata) : list;
  }

  // v24277 — A CHECK-IN SCREEN SPEAKS TWO LANGUAGES AT A TIME, as the boards
  // do: those of this TV, or those the design was narrowed to, else those of
  // the airport (its record, as a board reads them), French first in Quebec.
  // With more than two, pairs take turns; every other kind shows one.
  function languageTurns() {
    const list = languagesShown();
    if (documentModel.family !== 'checkin') return list.map(function (code) { return [code]; });
    if (fixedLanguage) return [[fixedLanguage]];
    let own = list;
    if (!(tvLanguages && tvLanguages.length) && documentModel.languages.enabled.length >= Schema.LANGUAGES.length) {
      own = BoardStrings.resolveLangs({ iata: airport.iata, configured: Render.airportRecord(airport.iata).langs }).langs;
    }
    own = BoardStrings.frenchFirst(own, airport.iata);
    const turns = [];
    for (let at = 0; at < own.length; at += 2) turns.push(own.slice(at, at + 2));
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
    if (!documentModel || documentModel.family !== 'checkin' || window.innerHeight > window.innerWidth) return '';
    let turned = params.get('rot') || '';
    if (!turned && !params.get('orient') && tvMode) {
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
    if (documentModel.family !== 'checkin' || !(ratio >= 0.5 && ratio <= 2.4)) return canvas;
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

  function dataBadge() {
    if (dataHealth.fallback) return { canvas: 'PREVIEW FALLBACK', label: 'Preview fallback', fallback: true };
    if (dataHealth.source === 'operational-read-only') return { canvas: 'READ-ONLY FLIGHTS', label: 'Read-only flights', fallback: false };
    return { canvas: 'PREVIEW', label: 'Preview data', fallback: false };
  }

  // v24238 — the page of each table and the picture of each ad as last
  // drawn, in the state then on screen (Render.turnOf): the clock below draws
  // again only when one of them changes
  let sceneDrawn = 'default';
  let turnsDrawn = '';
  let partsOn = {};   // since when each part is on the screen (renderFrame)
  function turnsAt(scene, rows, nowMs) {
    const context = { family: documentModel.family, rows: rows, nowMs: nowMs };
    return Render.effectiveModules(documentModel, scene).map(function (module) { return Render.turnOf(module, context); }).join('|');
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

  function renderFrame() {
    if (!documentModel) return;
    const frame = $('#playerFrame');
    const language = Schema.LANGUAGES.find(function (item) { return item.code === activeLanguage(); }) || Schema.LANGUAGES[0];
    const clock = clockNow(language.code);
    const rows = { departures: baseRows('departures'), arrivals: baseRows('arrivals') };
    const scene = Render.evaluateStateRules(documentModel, { clock: clock, rows: rows });
    const nowMs = Date.now();
    sceneDrawn = scene;
    turnsDrawn = turnsAt(scene, rows, nowMs);
    const sceneEntry = documentModel.scenes.find(function (item) { return item.id === scene; });
    const badge = dataBadge();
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
      // since when each part is on: how it comes on is drawn once (the Motion
      // tab of the Studio)
      since: partsOn,
      airport: documentModel.airport,
      family: documentModel.family,
      canvas: canvas,
      language: language.code,
      languages: activeLanguages(),
      direction: language.direction,
      scene: scene,
      // the scene's name is the operator's; the canvas shows it only in the
      // editor (studio-render.js weatherFooterContent)
      sceneLabel: sceneEntry ? sceneEntry.label : '',
      dataBadge: liveDesign ? '' : badge.canvas,
      clock: clock,
      weather: underSky(weatherNow),
      // on a TV, the weather where its next flight goes (destination-weather)
      destinationWeather: liveDesign ? underSky(destinationWeather) : undefined,
      gate: liveDesign && tvLine && tvLine.board === 'gids' ? tvLine.gate || '' : '',
      feedDown: liveDesign && flightsDown,
      // v24278 — the rows have not come in yet: a check-in screen then says
      // nothing of its flights, rather than that there are none
      rowsPending: liveDesign && !flightRowsLoaded,
      rows: rows,
      nextLanguage: nextLanguageLabel(),
      brandLogo: documentModel.brand && documentModel.brand.logo || '',
      nowMs: nowMs,
      strictWords: liveDesign ? true : false,
      selectedId: null,
      editing: false,
      showGrid: false,
      showSafe: false
    });
    fitFrame(frame);
    followYear();
    const badgeNode = $('#playerBadge');
    badgeNode.hidden = false;
    badgeNode.className = 'player-badge' + (badge.fallback ? ' is-fallback' : '');
    badgeNode.innerHTML = '<i></i><b>' + Render.escapeHTML(displayName || documentModel.name) + '</b> ' +
      Render.escapeHTML((documentIsDraft ? 'draft preview' : 'v' + documentVersion) + ' · ' + badge.label + ' · ' + documentModel.airport.iata); // i18n-ok: operator
    if (tvMode) badgeNode.hidden = true;
  }

  function ensurePilotRouter() {
    if (typeof window.adbFetch === 'function') return Promise.resolve(window.adbFetch);
    if (pilotRouterPromise) return pilotRouterPromise;
    window.AP = window.AP || {};
    // the airport's zone, as the published design carries it (the server
    // stores each design with its airport's zone, the boards' AP)
    window.AP[airport.iata] = window.AP[airport.iata] || { tz: airport.timezone || 'UTC' };
    window._yqmCacheAircraftMerge = window._yqmCacheAircraftMerge || async function () {};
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
      names.src = '../js/shared-names.js?v=24278';
      names.async = true;
      names.addEventListener('load', function () { done(); });
      names.addEventListener('error', function () { done(); });
      document.head.appendChild(names);
    });
    pilotRouterPromise = new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      script.src = '../js/feed-router.js?v=24278';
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

  async function refreshData() {
    if (liveDesign) { await refreshLiveData(); return; }
    try {
      const departures = await dataAdapter.flights('departures');
      const departureHealth = await dataAdapter.health();
      const arrivals = await dataAdapter.flights('arrivals');
      const arrivalHealth = await dataAdapter.health();
      if (requestedDataMode === 'pilot' && (departureHealth.fallback || arrivalHealth.fallback)) {
        const preview = StudioData.previewAdapter();
        flightRows = await preview.flights('departures');
        arrivalRows = await preview.flights('arrivals');
        dataHealth = Object.assign({}, departureHealth.fallback ? departureHealth : arrivalHealth, { fallback: true, source: 'preview' });
      } else {
        flightRows = departures;
        arrivalRows = arrivals;
        dataHealth = arrivalHealth;
      }
      try { weatherNow = await dataAdapter.weather(); } catch (error) { weatherNow = weatherNow || null; }
      flightRowsLoaded = true;
    } catch (error) {
      flightRowsLoaded = true;
      dataHealth = { ok: false, source: 'preview', fallback: true, reason: error && error.message || 'Airport data unavailable.' }; // i18n-ok: debug
    }
    renderFrame();
  }

  function reloadDocument() {
    const resolved = resolveDocument();
    if (!resolved) { documentModel = null; renderSetup(); return; }
    documentModel = resolved;
    document.title = documentModel.name + ' · Orion Display Player'; // i18n-ok: operator
    renderFrame();
  }

  // A frame that fails to draw on a TV is a broken design: the TV goes to
  // its normal board (the editor and a staff preview show what they can).
  function drawFrame() {
    try { renderFrame(); }
    catch (error) {
      if (tvMode) { toBoard(tvLine, true); return; }
      throw error;
    }
  }

  function boardAddress(line) {
    // the normal board of a check-in TV is the departures of its airport
    // (the same page as fids-core.js _fidsScreenBoardPage)
    const page = line.board === 'fids' || line.board === 'checkin' ? 'fids.html' : line.board === 'bids' ? 'bids.html' : 'gids.html';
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
  function toBoard(line, failed) {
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
    location.replace(line && line.claimed && line.airport && line.board ? boardAddress(line) : '/screen.html');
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
  function followLine() {
    return readJson(API + '/api/screens/' + tvScreen).then(function (line) {
      if (!line || typeof line !== 'object' || line.missing) return null;
      if (line.claimed === false) { toBoard(null, false); return null; }
      tvLine = line;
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
          location.replace(next);
        } else toBoard(line, false);
        return null;
      }
      return line;
    });
  }

  // The published design, from the server. A design that is gone, or that
  // the schema cannot read, or is not for this kind of screen, is broken.
  function loadLiveDesign() {
    // the version it plays: the server answers { same } without the design
    const have = documentModel && documentVersion ? '?have=' + documentVersion : '';
    return readJson(API + '/api/studio/live/' + encodeURIComponent(airport.iata) + '/' + encodeURIComponent(liveDesign) + have).then(function (answer) {
      if (!answer) return false;                                    // offline: keep what is on screen
      if (answer.same && documentModel && answer.version === documentVersion) return false;
      if (answer.missing || !answer.document) { if (tvMode) toBoard(tvLine, true); return false; }
      // v24278: a design made on a real board is played by that board, and
      // nothing of it is drawn here. A TV whose line could not be read goes
      // there by what the design says; one whose line was read and does not say
      // so would be sent back here by the board, so it keeps its normal board.
      const family = answer.document.base === 'board' && /^(fids|gids|bids)$/.test(answer.document.family) ? answer.document.family : '';
      if (family) {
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
      const fits = !!next && (!tvLine || !tvLine.board || next.family === tvLine.board);
      if (!validation.valid || !fits) { if (tvMode) toBoard(tvLine, true); return false; }
      if (next.airport && next.airport.timezone) airport.timezone = next.airport.timezone;
      documentModel = next;
      documentVersion = answer.version || 1;
      documentIsDraft = false;
      displayName = tvLine && tvLine.name || '';
      return true;
    });
  }

  // A docked airport takes its registered screens to the tour, as the
  // boards do (fids-core.js _fidsDockedSelfCheck); the tour brings the TV
  // back here once the airport is out of the dock (rotate.html checkHome).
  function checkDock() {
    if (!tvMode || window.self !== window.top) return;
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
      if (!routerFetch) { if (tvMode) toBoard(tvLine, true); return; }
      dataAdapter = StudioData.operationalReadOnlyAdapter(routerFetch, airport);
    }
    let failed = 0;
    try { flightRows = await dataAdapter.flights('departures'); } catch (error) { failed += 1; }
    try { arrivalRows = await dataAdapter.flights('arrivals'); } catch (error) { failed += 1; }
    // no rows because the feed could not be read says so (feedUnavailable)
    flightsDown = failed > 0 && !flightRows.length && !arrivalRows.length;
    flightRowsLoaded = true;
    dataHealth = { ok: true, source: 'operational-read-only', fallback: false };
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

  async function refreshWeather() {
    if (!documentModel) return;
    // the airport's own: the weather strip, and {weather.temp} in any words
    weatherNow = await weatherFor(airport.iata);
    if (documentModel.modules.some(function (module) { return module.type === 'destination-weather'; })) {
      const next = baseRows('departures')[0];
      const code = next && (String(next[1]).match(/\(([A-Z0-9]{3,4})\)$/) || [])[1];
      destinationWeather = code ? await weatherFor(code) : null;
    }
  }

  async function startLive() {
    $('#playerSetup').hidden = true;
    if (tvMode) {
      // offline at the start: the design alone, and the line on the next turn
      await followLine();
      if (leaving) return;
    }
    const loaded = await loadLiveDesign();
    if (leaving) return;
    if (!loaded && !documentModel) {
      if (!tvMode) { displayName = liveDesign; renderSetup(); }
      else setTimeout(function () { if (!documentModel) toBoard(tvLine, true); }, FOLLOW_MS);
      return;
    }
    drawFrame();
    await refreshLiveData();
    if (tvMode) {
      setInterval(function () { if (!leaving) followLine(); }, FOLLOW_MS);
      setInterval(function () { if (!leaving) loadLiveDesign().then(function (fresh) { if (fresh) drawFrame(); }); }, DESIGN_MS);
      setTimeout(checkDock, 8000);
      setInterval(checkDock, DOCK_MS);
    }
  }

  // the screen of a check-in design changed its shape, or the record of its
  // airport came in (studio-render.js airportRecord)
  window.addEventListener('resize', function () {
    if (documentModel && documentModel.family === 'checkin') drawFrame();
  });

  window.addEventListener('storage', function (event) {
    if (!event.key || liveDesign) return;
    if (event.key.indexOf(PUBLISHED_KEY) === 0) reloadDocument();
  });

  setInterval(function () {
    if (liveDesign) { if (documentModel) drawFrame(); return; }
    if (!documentModel) { reloadDocument(); return; }
    renderFrame();
  }, 20000);

  // A table's next page or an ad's next picture, within a second of its
  // time, drawn once (a weak TV stick is not asked to draw the same frame
  // again every tick); the modules are those of the state on screen.
  setInterval(function () {
    if (!documentModel) return;
    const rows = { departures: baseRows('departures'), arrivals: baseRows('arrivals') };
    if (turnsAt(sceneDrawn, rows, Date.now()) !== turnsDrawn) drawFrame();
  }, 1000);

  let rotationCounter = 0;
  setInterval(function () {
    if (!documentModel || fixedLanguage) return;
    if (languageTurns().length < 2) return;
    rotationCounter += 1;
    if (rotationCounter < (documentModel.languages.rotationSeconds || 12)) return;
    rotationCounter = 0;
    languageIndex = (languageIndex + 1) % languageTurns().length;
    drawFrame();
  }, 1000);

  setInterval(function () { if (documentModel) refreshData(); }, 60000);


  // the fonts of Japanese, Chinese and Arabic come in after the first draw
  // (and a language's own font when its turn first comes): what was fitted
  // with the fonts before them is fitted again
  try {
    const refit = function () { fitFrame($('#playerFrame')); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);
    if (document.fonts && typeof document.fonts.addEventListener === 'function') document.fonts.addEventListener('loadingdone', refit);
  } catch (error) {}

  (async function start() {
    if (liveDesign) { await startLive(); return; }
    reloadDocument();
    if (requestedDataMode === 'pilot') {
      let routerFetch = null;
      try { routerFetch = await ensurePilotRouter(); } catch (error) {}
      dataAdapter = StudioData.choose({ mode: 'pilot', airport: airport, routerFetch: routerFetch });
    }
    await refreshData();
  })();
})();
