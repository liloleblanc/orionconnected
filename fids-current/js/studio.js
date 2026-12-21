(function () {
  'use strict';

  // a design on the real board (base: 'board') is kept in order by its own
  // editor, js/studio-board.js; every other one by the schema, as before
  const Boards = window.OrionStudioBoard;
  const Schema = !Boards || !window.OrionStudioSchema ? window.OrionStudioSchema : Object.assign({}, window.OrionStudioSchema, {
    normalizeDocument: function (value) { return Boards.isBoard(value) ? Boards.normalize(value, window.OrionStudioSchema.normalizeDocument) : window.OrionStudioSchema.normalizeDocument(value); }
  });
  const Airports = window.OrionStudioAirports;
  const StudioData = window.OrionStudioData;
  const Render = window.OrionStudioRender;
  if (!Schema || !Boards || !Airports || !StudioData || !Render) throw new Error('Airport Display Studio dependencies did not load.');
  // v24042 — the Studio's canvas is a preview, an example of a screen: its
  // clock reads 10:10 (BoardStrings.clockNow, the watch-advert convention).
  // The scene rules still run on the real minutes. ?clock=live shows the time.
  try { if (window.BoardStrings) window.BoardStrings.setDemoClock(true); } catch (e) {}

  const $ = function (selector, parent) { return (parent || document).querySelector(selector); };
  const $$ = function (selector, parent) { return Array.from((parent || document).querySelectorAll(selector)); };
  const familyCodes = { fids: 'FT', gids: 'GT', bids: 'BT', checkin: 'CI', baggage: 'BO' };
  const familyTitles = { fids: 'Flight information', gids: 'Gate information', bids: 'Baggage information', checkin: 'Check-in information', baggage: 'Baggage operations' };
  const DEFAULT_SCENE_IDS = ['default', 'highlight', 'delay', 'emergency'];
  const templateCatalog = [
    { id: 'blank', family: 'fids', name: 'Blank canvas', description: 'An empty 16:9 display — build it yourself from blocks and modules.', format: '16:9 · HD' },
    { id: 'yqm-departures', family: 'fids', name: 'YQM Departures — Master', description: 'Live flights, destination weather and an advertising zone.', format: '16:9 · 4K' },
    { id: 'gate-welcome', family: 'gids', name: 'Gate Welcome', description: 'Airline brand, assigned flight and boarding takeover states.', format: '16:9 · HD' },
    { id: 'carousel-baggage', family: 'bids', name: 'Carousel Baggage', description: 'Arrivals, belt assignments and passenger claim messages.', format: '16:9 · HD' },
    { id: 'common-use-checkin', family: 'checkin', name: 'Common-use Check-in', description: 'Airline branding, counters, queues and multilingual guidance.', format: 'Landscape + portrait' },
    { id: 'ramp-baggage', family: 'baggage', name: 'Ramp Baggage Ops', description: 'Unload milestones, transfers, priority bags and system health.', format: 'Ultrawide' },
    { id: 'emergency-override', family: 'fids', name: 'Emergency', description: 'A red screen that says to follow the staff.', format: '16:9 · HD' }
  ];

  // what a starter makes
  function templateDocument(template) {
    const iata = airportContext.iata;
    const blank = template.id === 'blank';
    const emergency = template.id === 'emergency-override';
    const created = Schema.newDocument({ airport: airportContext, family: template.family, blank: blank || emergency, name: blank ? iata + ' Blank display' : emergency ? iata + ' Emergency' : template.name.replace('YQM', iata) });
    if (emergency) {
      // the words of the boards' own emergency screen, whole in nine languages
      const lines = [['emergencyTitle', 4.2, '#ffd7d8', 14, 14], ['followStaff', 6.4, '#ffffff', 32, 34], ['', 2.6, '#ffd7d8', 74, 10]];
      created.canvas.background = '#7f1114';
      created.modules = lines.map(function (line, index) {
        const words = {};
        NINE.forEach(function (code) { words[code] = line[0] ? window.BoardStrings.bs(line[0], code) : '{airport.name}'; });
        return Schema.normalizeModule({ type: 'text', order: index, props: { text: words, size: line[1], weight: 900, color: line[2], align: 'center' }, layout: { x: 5, y: line[3], w: 90, h: line[4] } }, created.family, index);
      });
    }
    return created;
  }
  // v24238 — the airport this browser last showed on a board, for a site of
  // ours whose address names none (studio-airports.js resolve)
  function rememberedAirport() {
    try { return sessionStorage.getItem('fids_airport') || localStorage.getItem('fids_airport') || ''; } catch (error) { return ''; }
  }
  const airportContext = Airports.resolve(location.hostname, location.search, rememberedAirport());
  // what an older Studio kept here under a site of ours ("fids" at
  // fids.orionconnected.com) moves to this airport before the draft is read
  try { Schema.adoptStrandedDesigns(localStorage, Airports.strandedLabel(location.hostname), airportContext); } catch (error) {}
  const requestedDataMode = StudioData.runtimeMode(location.search);
  let dataAdapter = StudioData.choose({ mode: 'preview', airport: airportContext });
  let dataHealth = requestedDataMode === 'pilot'
    ? { ok: true, source: 'pilot-pending', fallback: false }
    : { ok: true, source: 'preview', fallback: false };
  let flightRows = [];
  let arrivalRows = [];
  let flightRowsLoaded = false;
  let weatherNow = null;
  let pilotRouterPromise = null;
  let documentModel = loadDraft();
  // v24278 — three ways to see this page: the start page (what to make, and
  // the designs there are), the simple view (one panel, plain words) and the
  // full view (More tools: everything the Studio has). See THE EASY WAY below.
  let view = 'start';
  // the editor of the real boards (js/studio-board.js), made with the page
  let boardEditor = null;
  function onBoard() { return Boards.isBoard(documentModel); }
  let selectedModuleId = null;
  let selectedTab = 'design';
  let selectedScene = 'default';
  let stateMode = 'manual';
  let libraryTab = 'modules';
  let previewLanguage = documentModel.languages.primary;
  let zoomFactor = 1;
  let showGrid = true;
  let showSafe = false;
  let toastTimer = null;
  let hushed = false;
  let clockTimer = null;
  let assetManifest = null;
  let mediaLibrary = null;
  const ASSET_PAGE_SIZE = 30;

  /* ── Data presentation ─────────────────────────────────────────────── */

  function dataPresentation() {
    const familyNeedsFutureContract = documentModel && (documentModel.family === 'checkin' || documentModel.family === 'baggage');
    if (requestedDataMode === 'pilot' && familyNeedsFutureContract) {
      return {
        label: 'Preview · data contract pending',
        canvas: 'PREVIEW · DATA CONTRACT PENDING',
        className: 'is-preview',
        detail: Schema.DISPLAY_FAMILIES[documentModel.family].label + ' remains on clearly labelled preview data until its dedicated operational contract is connected.'
      };
    }
    if (dataHealth.fallback) {
      return {
        label: 'Preview fallback',
        canvas: 'PREVIEW FALLBACK',
        className: 'is-fallback',
        detail: 'The private pilot source is unavailable. Clearly labelled preview data is shown; no live display is affected.'
      };
    }
    if (dataHealth.source === 'operational-read-only') {
      return {
        label: 'Read-only flight data',
        canvas: 'READ-ONLY FLIGHTS',
        className: 'is-operational',
        detail: 'The Studio is reading flights from the existing airport route. Weather, advertising and operational modules remain separately scoped, and there is no assignment or write access.'
      };
    }
    if (dataHealth.source === 'pilot-pending') {
      return {
        label: 'Connecting read-only pilot',
        canvas: 'PILOT CONNECTING',
        className: 'is-pending',
        detail: 'The private pilot is connecting without changing the recovered live renderer.'
      };
    }
    return {
      label: 'Preview data',
      canvas: 'PREVIEW',
      className: 'is-preview',
      detail: 'Local Studio sample data. It is never assigned to a live display.'
    };
  }

  function updateDataStatus() {
    const node = $('#studioDataStatus');
    if (!node) return;
    const presentation = dataPresentation();
    node.className = 'data-status ' + presentation.className;
    node.innerHTML = '<i></i><span>' + escapeHTML(presentation.label) + '</span>';
  }

  function ensurePilotRouter() {
    if (typeof window.adbFetch === 'function') return Promise.resolve(window.adbFetch);
    if (pilotRouterPromise) return pilotRouterPromise;
    window.AP = window.AP || {};
    window.AP[airportContext.iata] = window.AP[airportContext.iata] || { tz: airportContext.timezone || 'UTC' };
    window._yqmCacheAircraftMerge = window._yqmCacheAircraftMerge || async function () {};
    // The code list and the name words of the boards (shared-names.js), for
    // the live list, as the player loads them (studio-player.js): the list
    // keeps off what the boards keep off (studio-data.js rowOffEveryScreen).
    // The page loads the file before the renderer (studio/index.html), which
    // names the airlines of the rows from it; this asks for it again only if
    // that copy did not arrive.
    const namesReady = new Promise(function (done) {
      if (window.FIDS_SHARED_OFF_BOARD) { done(); return; }
      const names = document.createElement('script');
      names.src = '../js/shared-names.js?v=24283';
      names.async = true;
      names.addEventListener('load', function () { done(); });
      names.addEventListener('error', function () { done(); });
      document.head.appendChild(names);
    });
    pilotRouterPromise = new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      script.src = '../js/feed-router.js?v=24283';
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

  /* ── Draft persistence ─────────────────────────────────────────────── */

  function loadDraft() {
    const scopedKey = Schema.airportStorageKey(Schema.DRAFT_KEY, airportContext);
    try {
      const raw = localStorage.getItem(scopedKey);
      if (raw) return wordsToMaps(Schema.normalizeDocument(JSON.parse(raw)));
      const legacyUnscoped = airportContext.id === 'yqm' ? localStorage.getItem(Schema.DRAFT_KEY) : null;
      if (legacyUnscoped) {
        const migrated = Schema.normalizeDocument(JSON.parse(legacyUnscoped));
        migrated.airport = Object.assign({}, airportContext);
        migrated.deployment.host = airportContext.siteHost;
        return migrated;
      }
    } catch (error) {}
    return Schema.newDocument({ airport: airportContext, name: airportContext.iata + ' Departures · Master' });
  }

  // NOTHING IS KEPT BEFORE THE FIRST CHANGE. A screen just made is only on
  // this page: not in the list, not in the address, not at the airport. The
  // first change, or putting it on a TV, keeps it (keepFresh).
  let freshOne = null;
  function untouched() { return !!freshOne && freshOne.id === documentModel.id && (freshOne.was === null || freshOne.was === documentSnapshot()); }
  function keepFresh() {
    if (!freshOne || freshOne.id !== documentModel.id) return;
    rememberMade(documentModel.id, freshOne.was);
    freshOne = null;
    createdHere[documentModel.id] = true;
    if (view !== 'start') nameAddress(documentModel.id);
    persistDraft();
  }
  function startFresh(created, message) {
    freshOne = { id: created.id, was: null };
    adoptDocument(created, message);
    freshOne.was = documentSnapshot();
  }

  // PUT BACK AS IT WAS, a design is no design: the everyday board under another
  // name. This browser remembers what each one was when it was made, its name
  // too. The same again, it leaves the list, and the airport with it; one that
  // was ever put on a TV stays.
  const MADE_KEY = 'orion_studio_made:v1';
  function madeAs() { try { const all = JSON.parse(localStorage.getItem(MADE_KEY) || '{}'); return all && typeof all === 'object' ? all : {}; } catch (error) { return {}; } }
  function rememberMade(id, was) {
    const all = madeAs(), ids = Object.keys(all);
    ids.slice(0, Math.max(0, ids.length - 59)).forEach(function (old) { delete all[old]; });
    if (was) all[id] = was; else delete all[id];
    try { localStorage.setItem(MADE_KEY, JSON.stringify(all)); } catch (error) {}
  }
  function nothingIn(entry) {
    const was = entry && madeAs()[entry.id], saved = entry && cloud.docs[entry.id];
    if (!was || (Sign && Sign.token && !cloud.loaded)) return false;
    if (saved ? saved.published || !cloud.canChange || !copyHereIsNewest(entry) : !cloud.signedIn && syncedTimes(airportContext)[entry.id]) return false;
    const bare = function (doc) { return JSON.stringify(Object.assign({}, Schema.normalizeDocument(doc), { updatedAt: '', airport: '' })); };
    return bare(JSON.parse(was)) === bare(entry);
  }
  // Not while a window is open: what stands in it (Which TV?, the words) is
  // about a design that would be gone under it. Looked at again when it closes.
  let dropping = false;
  function dropUnchanged() {
    const entry = !dropping && !cloud.saving && !anyWindowOpen() && loadDocuments().find(nothingIn);
    if (!entry) return;
    dropping = true;
    // a save of it that waits its moment would bring it back
    if (documentModel.id === entry.id) { clearTimeout(cloudTimer); cloudTimer = null; }
    removeDesign(entry.id, true).then(function (problem) {
      dropping = false;
      if (problem) return;
      rememberMade(entry.id, '');
      if (view === 'start') renderStart();
      dropUnchanged();
    });
  }

  function persistDraft() {
    if (untouched()) return true;
    try {
      const draftKey = Schema.airportStorageKey(Schema.DRAFT_KEY, documentModel.airport);
      const documentsKey = Schema.airportStorageKey(Schema.STORAGE_KEY, documentModel.airport);
      localStorage.setItem(draftKey, JSON.stringify(documentModel));
      const all = JSON.parse(localStorage.getItem(documentsKey) || '{}') || {};
      all[documentModel.id] = documentModel;
      localStorage.setItem(documentsKey, JSON.stringify(all));
      return true;
    } catch (error) {
      toast('This browser could not save the draft.');
      return false;
    }
  }

  function saveDraft(message) {
    // the name is read from its field only while that field is on screen: on
    // the start page nothing has filled it in, and the design took its name
    // from there
    if (view !== 'start') {
      const typed = $('#studioName').value.trim();
      if (typed !== String(documentModel.name || '').trim()) documentModel.name = typed || 'Untitled display';
    }
    clearTimeout(keepTimer);
    keepTimer = null;
    if (untouched()) { if (message) toast(message); return; }
    keepFresh();
    documentModel.updatedAt = new Date().toISOString();
    if (captureHistory()) { if (lookOnly()) ownCopy(); else noteChange(documentModel.id, true); }
    if (!persistDraft()) return;
    $('#studioAutosave').textContent = 'Autosaved in this browser just now';
    scheduleCloudSave();
    updateSaveState();
    renderScenes();
    if (message) toast(message);
  }

  /* ── Undo / redo ───────────────────────────────────────────────────── */

  const HISTORY_LIMIT = 50;
  let historyUndo = [];
  let historyRedo = [];
  let historySnapshot = null;

  function documentSnapshot() {
    const copy = JSON.parse(JSON.stringify(documentModel));
    copy.updatedAt = '';
    return JSON.stringify(copy);
  }

  // says whether the design changed since the step before
  function captureHistory() {
    const current = documentSnapshot();
    if (historySnapshot === null) { historySnapshot = current; return false; }
    if (current === historySnapshot) return false;
    historyUndo.push(historySnapshot);
    if (historyUndo.length > HISTORY_LIMIT) historyUndo.shift();
    historyRedo = [];
    historySnapshot = current;
    updateHistoryButtons();
    return true;
  }

  function restoreSnapshot(snapshot) {
    documentModel = Schema.normalizeDocument(JSON.parse(snapshot));
    historySnapshot = documentSnapshot();
    if (!documentModel.modules.some(function (module) { return module.id === selectedModuleId; })) selectedModuleId = null;
    if (!documentModel.scenes.some(function (scene) { return scene.id === selectedScene; })) selectedScene = 'default';
    documentModel.updatedAt = new Date().toISOString();
    persistDraft();
    // a step back is a change: the airport keeps it too
    if (!lookOnly()) { noteChange(documentModel.id, true); scheduleCloudSave(); }
    render();
    // its fields too, also with the cursor in one: they would go on writing
    // to the design from before this step back
    renderEasyPanel(true);
    updateHistoryButtons();
  }

  function undo() {
    if (!historyUndo.length) return;
    historyRedo.push(documentSnapshot());
    restoreSnapshot(historyUndo.pop());
  }

  function redo() {
    if (!historyRedo.length) return;
    historyUndo.push(documentSnapshot());
    restoreSnapshot(historyRedo.pop());
  }

  function updateHistoryButtons() {
    $('#studioUndo').disabled = $('#easyUndo').disabled = !historyUndo.length;
    $('#studioRedo').disabled = $('#easyRedo').disabled = !historyRedo.length;
  }

  /* ── Model helpers ─────────────────────────────────────────────────── */

  // What is picked when nothing was: the full view picks the first module, as
  // always; the simple view picks nothing, and its panel says what to do.
  function firstPick() {
    return view === 'full' && documentModel.modules[0] && documentModel.modules[0].id || null;
  }

  function setFamily(family) {
    if (!Schema.DISPLAY_FAMILIES[family]) return;
    const previous = documentModel.family;
    documentModel.family = family;
    documentModel.canvas.width = family === 'baggage' ? 2560 : 1920;
    if (previous !== family) {
      documentModel.modules = Schema.modulesFor(family).map(function (module, index) {
        return Schema.normalizeModule({ type: module.type, enabled: module.defaultEnabled !== false, order: index }, family, index);
      });
      selectedModuleId = documentModel.modules[0] && documentModel.modules[0].id;
    }
    render();
    if (previous !== family) saveDraft('Now a ' + Schema.DISPLAY_FAMILIES[family].label + ' screen. Undo brings the other one back.');
  }

  function moduleDefinition(module) {
    const registry = Schema.MODULE_REGISTRY[documentModel.family] || [];
    return registry.find(function (item) { return item.type === module.type; }) ||
      Schema.blockDefinition(module.type) ||
      { label: module.type, description: 'Custom module' };
  }

  function selectedModule() {
    return documentModel.modules.find(function (module) { return module.id === selectedModuleId; }) || null;
  }

  function moduleById(id) {
    return documentModel.modules.find(function (module) { return module.id === id; }) || null;
  }

  function selectModule(id, options) {
    selectedModuleId = id;
    renderModulesPane();
    renderCanvas();
    if (!options || options.inspector !== false) renderInspector();
  }

  // the safe area is where the templates place their parts (2 to 98 %, css
  // .cm-safe): at 3 % the first touch of a part made it narrower
  const SAFE_INSET = 2;
  function clampLayout(layout, keepSafe) {
    const inset = keepSafe && documentModel.canvas.safeArea ? SAFE_INSET : 0;
    const result = {
      w: Math.min(100 - inset * 2, Math.max(4, layout.w)),
      h: Math.min(100 - inset * 2, Math.max(4, layout.h))
    };
    result.x = Math.min(100 - inset - result.w, Math.max(inset, layout.x));
    result.y = Math.min(100 - inset - result.h, Math.max(inset, layout.y));
    return {
      x: Math.round(result.x * 100) / 100,
      y: Math.round(result.y * 100) / 100,
      w: Math.round(result.w * 100) / 100,
      h: Math.round(result.h * 100) / 100
    };
  }

  function moduleKeepsSafe(module) {
    if (typeof module.props.keepSafe === 'boolean') return module.props.keepSafe;
    return moduleDefinition(module).keepSafe !== false;
  }

  /* ── State-scoped editing ──────────────────────────────────────────────
     The default state edits the base modules; any other selected state
     records overrides (layout, visibility, props) on that scene only —
     each state is its own design over the same module deck. */

  function overrideTargetScene() {
    if (selectedScene === 'default') return null;
    return documentModel.scenes.find(function (scene) { return scene.id === selectedScene; }) || null;
  }

  function moduleOverride(moduleId) {
    const scene = overrideTargetScene();
    return scene && scene.overrides && scene.overrides[moduleId] || null;
  }

  function overrideEntry(moduleId) {
    const scene = overrideTargetScene();
    scene.overrides = scene.overrides || {};
    scene.overrides[moduleId] = scene.overrides[moduleId] || {};
    return scene.overrides[moduleId];
  }

  function effectiveModuleById(moduleId) {
    return Render.effectiveModules(documentModel, selectedScene).find(function (module) { return module.id === moduleId; }) || null;
  }

  function commitLayout(module, layout) {
    if (overrideTargetScene()) overrideEntry(module.id).layout = layout;
    else module.layout = layout;
  }

  function commitEnabled(module, enabled) {
    if (overrideTargetScene()) overrideEntry(module.id).enabled = enabled;
    else module.enabled = enabled;
  }

  function commitProp(module, key, value) {
    if (overrideTargetScene()) {
      const entry = overrideEntry(module.id);
      entry.props = entry.props || {};
      if (value === '' || value == null) delete entry.props[key];
      else entry.props[key] = value;
      if (!Object.keys(entry.props).length) delete entry.props;
      return;
    }
    if (value === '' || value == null) delete module.props[key];
    else module.props[key] = value;
  }

  function clearOverride(moduleId) {
    const scene = overrideTargetScene();
    if (scene && scene.overrides) delete scene.overrides[moduleId];
  }

  function leaveAutoForEditing() {
    if (stateMode !== 'auto') return;
    const active = activeSceneId();
    stateMode = 'manual';
    selectedScene = active;
    $('#studioState').value = selectedScene;
    renderScenes();
    const scene = documentModel.scenes.find(function (item) { return item.id === selectedScene; });
    toast('Auto is paused — editing “' + (scene ? scene.label : selectedScene) + '”.');
  }

  /* ── Rendering ─────────────────────────────────────────────────────── */

  // The clock and the date as a TV writes them, in the language on the
  // picture (studio-player.js clockNow): 10:10am and Sunday, December 20 in
  // English, 10:10 and dimanche 20 décembre in French.
  function clockNow(language) {
    const timezone = documentModel.airport.timezone;
    const BoardStrings = window.BoardStrings;
    const lang = BoardStrings.isLang(language) ? language : 'en';
    const now = new Date();
    // what the clock prints (10:10 in this preview); `now` stays real for the
    // date and the scene rules' minutes
    const shown = BoardStrings.clockNow(now, timezone);
    const day = { weekday: 'long', month: 'long', day: 'numeric' };
    // an airport whose zone the browser does not know: the zone of the computer
    const zone = BoardStrings.time(now, lang, timezone) ? timezone : undefined;
    const parts = BoardStrings.time(now, 'fr', zone).split(':');
    return {
      time: BoardStrings.time(shown, lang, zone),
      // v24238 — the 24-hour form, for a clock block set to 24 hours
      time24: BoardStrings.time(shown, lang, zone, { clock24: true }),
      date: BoardStrings.date(now, lang, day, zone),
      minutes: Number(parts[0]) * 60 + Number(parts[1])
    };
  }

  function activeSceneId() {
    if (stateMode !== 'auto') return selectedScene;
    return Render.evaluateStateRules(documentModel, {
      clock: clockNow(),
      rows: { departures: baseRows('departures'), arrivals: baseRows('arrivals') }
    });
  }

  function nextLanguageLabel() {
    const enabled = Render.languagesOf(documentModel);
    if (enabled.length < 2) return '';
    const index = enabled.indexOf(previewLanguage);
    const next = enabled[(index + 1 + enabled.length) % enabled.length];
    // the code alone, as a TV prints it (studio-player.js nextLanguageLabel)
    return next.toUpperCase();
  }

  function localFlights() {
    const list = documentModel.data && documentModel.data.flights;
    return Array.isArray(list) && list.length ? list : null;
  }

  function baseRows(direction) {
    if (direction !== 'arrivals') {
      const local = localFlights();
      if (local) return local.map(function (flight) { return [flight.flight, flight.city, flight.gate, flight.time, flight.status]; });
    }
    const rows = direction === 'arrivals' ? arrivalRows : flightRows;
    if (flightRowsLoaded && rows.length) return rows.map(function (flight) {
      const location = direction === 'arrivals' ? (flight.belt || '—') : (flight.gate || flight.belt || '—');
      return [flight.flight, flight.city + (flight.airport ? ' (' + flight.airport + ')' : ''), location, flight.time, flight.status];
    });
    if (flightRowsLoaded) return [];
    return (direction === 'arrivals' ? StudioData.PREVIEW_FLIGHTS.arrivals : StudioData.PREVIEW_FLIGHTS.departures).map(function (flight) {
      return [flight.flight, flight.city + ' (' + flight.airport + ')', direction === 'arrivals' ? flight.belt : flight.gate, flight.time, flight.status];
    });
  }

  function renderContext(overrides) {
    // a check-in screen: the two languages its TV shows, or the one that was
    // picked in More tools to look at
    const two = documentModel.family === 'checkin' ? checkinPair(documentModel) : null;
    const shown = two && (view !== 'full' || two.indexOf(previewLanguage) !== -1) ? two : null;
    const language = Schema.LANGUAGES.find(function (item) { return item.code === (shown && view !== 'full' ? shown[0] : previewLanguage); }) || Schema.LANGUAGES[0];
    const activeScene = activeSceneId();
    const scene = documentModel.scenes.find(function (item) { return item.id === activeScene; });
    return Object.assign({
      airport: documentModel.airport,
      family: documentModel.family,
      canvas: documentModel.canvas,
      language: language.code,
      languages: shown || undefined,
      turns: Render.languagesOf(documentModel),
      direction: language.direction,
      scene: activeScene,
      sceneLabel: view !== 'full' ? '' : scene ? scene.label : 'Default',
      dataBadge: view === 'full' ? dataPresentation().canvas : '',
      clock: clockNow(language.code),
      weather: weatherNow,
      rows: { departures: baseRows('departures'), arrivals: baseRows('arrivals') },
      nextLanguage: nextLanguageLabel(),
      brandLogo: documentModel.brand && documentModel.brand.logo || '',
      nowMs: Date.now(),
      selectedId: selectedModuleId,
      editing: true,
      showGrid: view === 'full' && showGrid,
      showSafe: view === 'full' && showSafe
    }, overrides || {});
  }

  let partsOn = {};   // since when each module is on the canvas: how it comes on
  function renderCanvas() {
    if (view === 'start') return;
    const canvas = $('#studioCanvas');
    canvas.hidden = onBoard();
    $('.easy-example').hidden = !onBoard() && !showsFlights(Render.effectiveModules(documentModel, selectedScene));
    if (onBoard()) { boardEditor.draw(); return; }
    boardEditor.hide();
    const context = renderContext();
    canvas.dataset.direction = context.direction;
    canvas.style.aspectRatio = documentModel.canvas.width + ' / ' + documentModel.canvas.height;
    canvas.style.width = view === 'simple' ? simpleWidth() + 'px' : 'min(' + Math.round(760 * zoomFactor) + 'px, ' + Math.round(92 * zoomFactor) + '%)';
    // v24237 — the canvas in design pixels, as the player draws it: the same
    // screen as on the TV, scaled down (css/studio-modules.css --dp)
    canvas.style.setProperty('--canvas-w', String(documentModel.canvas.width));
    partsOn = Render.partsSince(partsOn, documentModel, context.scene, context.nowMs);
    context.since = partsOn;
    canvas.innerHTML = Render.canvasHTML(documentModel, context);
    const blank = view === 'simple' && $('.cm-blank', canvas);
    if (blank) blank.innerHTML = '<b>An empty screen</b><span>Add words, a picture, a clock or a colour box.</span>';
    Render.fitText(canvas);
    updateZoomLabel();
  }

  // "Example flights" stands under the picture where there are flights on it
  const FLIGHT_PARTS = ['flight-table', 'claim-table', 'gate-flight', 'belt-hero', 'flight-assignment', 'ramp-milestones', 'transfer-bags', 'passenger-preview'];
  function showsFlights(modules) {
    return modules.some(function (module) { return module.enabled !== false && (FLIGHT_PARTS.indexOf(module.type) !== -1 || JSON.stringify(module.props || {}).indexOf('{flight') !== -1); });
  }

  function updateZoomLabel() {
    const label = $('#studioZoomLabel');
    if (!label) return;
    const width = $('#studioCanvas').getBoundingClientRect().width;
    if (width) label.textContent = Math.round(width / documentModel.canvas.width * 100) + '%';
  }

  function renderFamilies() {
    $('#studioFamilies').innerHTML = Object.keys(Schema.DISPLAY_FAMILIES).map(function (family) {
      return '<button data-family="' + family + '" class="' + (family === documentModel.family ? 'is-active' : '') + '">' + Schema.DISPLAY_FAMILIES[family].label + '</button>';
    }).join('');
    $$('#studioFamilies button').forEach(function (button) { button.addEventListener('click', function () { setFamily(button.dataset.family); }); });
  }

  function moduleCode(definition) {
    return definition.label.split(/\s+/).map(function (word) { return word[0]; }).join('').slice(0, 2).toUpperCase();
  }

  function renderModulesPane() {
    $('.search-field').hidden = libraryTab === 'layers';
    if (libraryTab === 'layers') { renderLayers(); return; }
    const query = $('#studioSearch').value.trim().toLowerCase();
    if (libraryTab === 'blocks') {
      const blocks = Schema.BUILDING_BLOCKS.filter(function (block) { return (block.label + ' ' + block.description).toLowerCase().indexOf(query) !== -1; });
      $('#studioModules').innerHTML = blocks.map(function (block) {
        return '<button class="module-card" data-add-here="' + block.type + '"><span class="module-code">' + moduleCode(block) + '</span><span><strong>' + escapeHTML(block.label) + '</strong><small>' + escapeHTML(block.description) + '</small></span><span>＋</span></button>';
      }).join('') || '<div class="library-note">No block has that word.</div>';
      $$('#studioModules [data-add-here]').forEach(function (button) { button.addEventListener('click', function () { addModuleOfType(button.dataset.addHere); }); });
      return;
    }
    const effectiveList = Render.effectiveModules(documentModel, selectedScene);
    $('#studioModules').innerHTML = effectiveList.slice().sort(function (a, b) { return a.order - b.order; }).map(function (module) {
      const definition = moduleDefinition(module);
      if (query && (definition.label + ' ' + definition.description).toLowerCase().indexOf(query) === -1) return '';
      const overridden = !!moduleOverride(module.id);
      return '<button class="module-card ' + (module.id === selectedModuleId ? 'is-active' : '') + (module.enabled === false ? ' is-off' : '') + '" data-module="' + module.id + '" style="' + (module.enabled === false ? 'opacity:.5' : '') + '">' +
        '<span class="module-code">' + moduleCode(definition) + '</span>' +
        '<span><strong>' + escapeHTML(definition.label) + (overridden ? ' <i class="override-dot" title="Overridden in this state"></i>' : '') + '</strong><small>' + escapeHTML(definition.description) + '</small></span>' +
        '<span data-toggle="' + module.id + '" title="' + (module.enabled === false ? 'Show in this state' : 'Hide in this state') + '">' + (module.enabled === false ? '○' : '●') + '</span></button>';
    }).join('');
    $$('#studioModules .module-card').forEach(function (button) {
      button.addEventListener('click', function (event) {
        const toggle = event.target.closest('[data-toggle]');
        if (toggle) {
          const module = moduleById(toggle.dataset.toggle);
          const effective = effectiveModuleById(module.id) || module;
          commitEnabled(module, effective.enabled === false);
          renderModulesPane(); renderCanvas(); renderInspector();
          saveDraft();
          return;
        }
        selectModule(button.dataset.module);
      });
    });
  }

  function renderLayers() {
    const effectiveList = Render.effectiveModules(documentModel, selectedScene);
    const ordered = effectiveList.slice().sort(function (a, b) { return b.order - a.order; });
    $('#studioModules').innerHTML = '<div class="layer-list">' + ordered.map(function (module, index) {
      const definition = moduleDefinition(module);
      const overridden = !!moduleOverride(module.id);
      return '<div class="layer-row' + (module.id === selectedModuleId ? ' is-active' : '') + (module.enabled === false ? ' is-off' : '') + '" data-layer="' + module.id + '">' +
        '<span>' + escapeHTML(definition.label) + (overridden ? ' <i class="override-dot" title="Overridden in this state"></i>' : '') + '</span>' +
        '<button data-move="up" title="Bring forward"' + (index === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button data-move="down" title="Send back"' + (index === ordered.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button data-visibility title="' + (module.enabled === false ? 'Show in this state' : 'Hide in this state') + '">' + (module.enabled === false ? '○' : '●') + '</button></div>';
    }).join('') + '</div><div class="library-note">Top of the list paints in front. Layer order is shared by every state; visibility and position can differ per state.</div>';
    $$('#studioModules .layer-row').forEach(function (row) {
      row.addEventListener('click', function (event) {
        const module = moduleById(row.dataset.layer);
        const move = event.target.closest('[data-move]');
        const visibility = event.target.closest('[data-visibility]');
        if (move) {
          if (stepInOrder(module, move.dataset.move === 'up' ? 1 : -1)) { renderModulesPane(); renderCanvas(); saveDraft(); }
          return;
        }
        if (visibility) {
          const effective = effectiveModuleById(module.id) || module;
          commitEnabled(module, effective.enabled === false);
          renderModulesPane(); renderCanvas(); renderInspector(); saveDraft();
          return;
        }
        selectModule(row.dataset.layer);
      });
    });
  }

  function sceneRuleGlyph(scene) {
    if (!scene.rule || scene.rule.kind === 'none') return '';
    if (scene.rule.kind === 'time') return '<span class="scene-rule-glyph" title="Time window ' + escapeHTML(scene.rule.from + '–' + scene.rule.to) + '">◷</span>';
    const condition = Schema.SCENE_RULE_CONDITIONS.find(function (item) { return item.id === scene.rule.condition; });
    return '<span class="scene-rule-glyph" title="' + escapeHTML(condition ? condition.label : 'Data rule') + '">⚡</span>';
  }

  function renderScenes() {
    if (view !== 'full') return;
    const autoActive = stateMode === 'auto' ? activeSceneId() : null;
    const ratio = documentModel.canvas.width + ' / ' + documentModel.canvas.height;
    $('#studioScenes').innerHTML = documentModel.scenes.map(function (scene) {
      const active = stateMode === 'auto' ? scene.id === autoActive : scene.id === selectedScene;
      const thumbContext = renderContext({ scene: scene.id, sceneLabel: scene.label, editing: false, selectedId: null, showGrid: false, showSafe: false });
      return '<button class="scene-card ' + (active ? 'is-active' : '') + '" data-scene="' + escapeHTML(scene.id) + '">' +
        '<span class="scene-thumb" style="aspect-ratio:' + ratio + ';--canvas-w:' + documentModel.canvas.width + '">' + Render.canvasHTML(documentModel, thumbContext) + '</span>' +
        '<span class="scene-gear" data-edit-scene="' + escapeHTML(scene.id) + '" title="State settings">⚙</span>' +
        '<span class="scene-name">' + escapeHTML(scene.label) + sceneRuleGlyph(scene) +
        (stateMode === 'auto' && scene.id === autoActive ? '<span class="scene-auto-badge">AUTO</span>' : '') + '</span></button>';
    }).join('');
    const picker = $('#studioState');
    picker.innerHTML = '<option value="__auto">Auto — follow rules</option>' + documentModel.scenes.map(function (scene) {
      return '<option value="' + escapeHTML(scene.id) + '">' + escapeHTML(scene.label) + '</option>';
    }).join('');
    picker.value = stateMode === 'auto' ? '__auto' : selectedScene;
    $$('#studioScenes .scene-thumb').forEach(function (thumb) { Render.fitText(thumb); });
    const hint = $('#studioSceneHint');
    if (hint) {
      if (stateMode === 'auto') {
        const scene = documentModel.scenes.find(function (item) { return item.id === autoActive; });
        hint.textContent = 'Auto — showing “' + (scene ? scene.label : 'Default') + '” by rule';
      } else if (selectedScene !== 'default') {
        const scene = documentModel.scenes.find(function (item) { return item.id === selectedScene; });
        hint.textContent = 'Editing “' + (scene ? scene.label : selectedScene) + '” — changes stay in this state';
      } else hint.textContent = '';
    }
    $$('#studioScenes .scene-card').forEach(function (button) {
      button.addEventListener('click', function (event) {
        const edit = event.target.closest('[data-edit-scene]');
        if (edit) { editStateDialog(edit.dataset.editScene); return; }
        stateMode = 'manual';
        selectedScene = button.dataset.scene;
        renderScenes(); renderModulesPane(); renderCanvas(); renderInspector();
      });
    });
  }

  /* ── Inspector ─────────────────────────────────────────────────────── */

  function pxFromPercent(value, axis) {
    const base = axis === 'x' ? documentModel.canvas.width : documentModel.canvas.height;
    return Math.round(value / 100 * base);
  }

  function percentFromPx(value, axis) {
    const base = axis === 'x' ? documentModel.canvas.width : documentModel.canvas.height;
    return (Number(value) || 0) / base * 100;
  }

  function switchHTML(id, on) {
    return '<i class="switch' + (on ? '' : ' is-off') + '" data-switch="' + id + '" role="switch" aria-checked="' + (on ? 'true' : 'false') + '"></i>';
  }

  function propsFields(module) {
    const type = module.type;
    if (type === 'flight-table' || type === 'claim-table') {
      const direction = module.props.direction || (documentModel.family === 'bids' || documentModel.family === 'baggage' ? 'arrivals' : 'departures');
      const hidden = module.props.columns && typeof module.props.columns === 'object' ? module.props.columns : {};
      const columnChips = [['logo', 'Logo'], ['airline', 'Airline'], ['destination', 'To/From'], ['flight', 'Flight'], ['gate', 'Gate'], ['time', 'Time'], ['status', 'Status']].map(function (item) {
        return '<button type="button" class="col-chip' + (hidden[item[0]] === false ? ' is-off' : '') + '" data-col="' + item[0] + '">' + item[1] + '</button>';
      }).join('');
      return '<div class="field-grid"><div class="field"><label>Direction</label><select data-prop="direction"><option value="departures"' + (direction === 'departures' ? ' selected' : '') + '>Departures</option><option value="arrivals"' + (direction === 'arrivals' ? ' selected' : '') + '>Arrivals</option></select></div>' +
        '<div class="field"><label>Order</label><select data-prop="sort"><option value=""' + (module.props.sort !== 'manual' ? ' selected' : '') + '>By time</option><option value="manual"' + (module.props.sort === 'manual' ? ' selected' : '') + '>As entered</option></select></div></div>' +
        '<div class="field-grid" style="margin-top:9px"><div class="field"><label>Rows per page</label><input data-prop="maxRows" type="number" min="3" max="12" value="' + (Number(module.props.maxRows) || 5) + '"></div>' +
        '<div class="field"><label>Page every (s)</label><input data-prop="pageSeconds" type="number" min="3" max="60" value="' + (Number(module.props.pageSeconds) || 8) + '"></div></div>' +
        '<div class="field" style="margin-top:9px"><label>Columns</label><div class="col-toggles">' + columnChips + '</div></div>' +
        '<div class="inspector-actions" style="margin-top:9px"><button data-action="edit-flights" type="button">✈ Edit the flight list</button></div>';
    }
    if (type === 'advertisement') {
      // v24238 — pictures shown in turn (the retired Template Designer's
      // rotating ad), from the asset or media library, never pasted in
      const pictures = Render.adPictures(module.props);
      const thumbs = pictures.length ? pictures.map(function (src, index) {
        return '<button type="button" class="col-chip" data-ad-remove="' + index + '" title="Take this picture out"><img src="' + escapeHTML(src) + '" alt="" style="height:22px;max-width:60px;object-fit:contain;vertical-align:middle"> ✕</button>';
      }).join('') : '<span style="color:var(--muted);font-size:10px">None: the headline and line show on their own.</span>';
      return wordField(module, 'headline', 'Headline', true, 'Welcome to&#10;New Brunswick.') +
        wordField(module, 'body', 'Supporting line', false, 'Airport-scoped campaign content.', true) +
        '<div class="field" style="margin-top:9px"><label>Pictures, shown in turn (' + pictures.length + ' of 8)</label><div class="col-toggles">' + thumbs + '</div></div>' +
        '<div class="inspector-actions" style="margin-top:7px"><button data-action="ad-add-picture" type="button"' + (pictures.length >= 8 ? ' disabled' : '') + '>🖼 Add a picture from the libraries</button></div>' +
        '<div class="field" style="margin-top:9px"><label>Seconds per picture</label><input data-prop="seconds" type="number" min="3" max="120" value="' + (Number(module.props.seconds) || 8) + '"></div>';
    }
    if (type === 'gate-flight') {
      return '<div class="field"><label>Gate override</label><input data-prop="gate" value="' + escapeHTML(module.props.gate || '') + '" placeholder="From live data"></div>';
    }
    if (type === 'boarding-state' || type === 'queue-guidance') {
      return wordField(module, 'body', 'Message', true, 'Tokens like {flight.flight} resolve live.');
    }
    if (type === 'oversize-message' || type === 'passenger-message') {
      return wordField(module, 'title', 'Title', false, '') + wordField(module, 'body', 'Message', true, '', true);
    }
    if (type === 'airline-brand' || type === 'flight-assignment') {
      // the words of an older design only where it has them: the counters
      // module says which counters they are
      return '<div class="field"><label>' + (type === 'airline-brand' ? 'Airline' : 'Flights of') + '</label><select data-airline>' + airlineOptions(String(module.props.airline || '')) + '</select></div>' +
        (type === 'airline-brand' && module.props.counters ? wordField(module, 'counters', 'Counter label', false, '', true) : '');
    }
    if (type === 'counter-status') return counterControls(module.props);
    if (type === 'airport-header') {
      const hasLogo = !!(documentModel.brand && documentModel.brand.logo);
      return wordField(module, 'title', 'Title override', false, 'Translated automatically') +
        wordField(module, 'brandName', 'Brand name', false, escapeHTML(documentModel.airport.name || ''), true) +
        '<div class="field" style="margin-top:9px"><label>Logo panel</label><select data-prop="panel"><option value=""' + (module.props.panel !== 'dark' ? ' selected' : '') + '>Light — for colour and dark logos</option><option value="dark"' + (module.props.panel === 'dark' ? ' selected' : '') + '>Dark — for white logos</option></select></div>' +
        '<div class="field" style="margin-top:9px"><label>Airport logo</label><div class="inspector-actions">' +
        '<button data-action="brand-pick" type="button">🖼 Pick a picture</button>' +
        '<button data-action="brand-upload" type="button">⬆ Use a logo from this computer…</button>' +
        (hasLogo ? '<button data-action="brand-clear" type="button">Remove logo (use the Orion mark)</button>' : '') +
        '</div><input type="file" id="brandLogoFile" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden></div>';
    }
    if (type === 'weather') {
      return wordField(module, 'ticker', 'Ticker message', false, 'Welcome to {airport.name}');
    }
    if (type === 'text') {
      return wordField(module, 'text', 'Text', true, 'Use {tokens} for live data') +
        '<div class="field-grid" style="margin-top:9px"><div class="field"><label>Size</label><input data-prop="size" type="number" min="1" max="12" step="0.2" value="' + (Number(module.props.size) || 2) + '"></div>' +
        '<div class="field"><label>Weight</label><select data-prop="weight"><option value="400"' + (Number(module.props.weight) === 400 ? ' selected' : '') + '>Regular</option><option value="700"' + (!module.props.weight || Number(module.props.weight) === 700 ? ' selected' : '') + '>Bold</option><option value="900"' + (Number(module.props.weight) === 900 ? ' selected' : '') + '>Black</option></select></div></div>' +
        '<div class="field-grid" style="margin-top:9px"><div class="field"><label>Colour</label><input data-prop="color" type="color" value="' + escapeHTML(/^#/.test(module.props.color || '') ? module.props.color : '#ffffff') + '"></div>' +
        '<div class="field"><label>Align</label><select data-prop="align"><option value=""' + (!module.props.align ? ' selected' : '') + '>Left</option><option value="center"' + (module.props.align === 'center' ? ' selected' : '') + '>Centre</option><option value="right"' + (module.props.align === 'right' ? ' selected' : '') + '>Right</option></select></div></div>';
    }
    if (type === 'box') {
      return '<div class="field-grid"><div class="field"><label>Fill</label><input data-prop="fill" type="color" value="' + escapeHTML(/^#/.test(module.props.fill || '') ? module.props.fill : '#f9c20b') + '"></div>' +
        '<div class="field"><label>Opacity %</label><input data-prop="opacity" type="number" min="5" max="100" value="' + (Number(module.props.opacity) || 100) + '"></div></div>' +
        '<div class="field-grid" style="margin-top:9px"><div class="field"><label>Corner radius</label><input data-prop="radius" type="number" min="0" max="20" step="0.5" value="' + (Number(module.props.radius) || 0) + '"></div>' +
        '<div class="field"><label>Skew °</label><input data-prop="skew" type="number" min="-45" max="45" value="' + (Number(module.props.skew) || 0) + '"></div></div>';
    }
    if (type === 'image') {
      return '<div class="field"><label>Asset</label><input data-prop="src" value="' + escapeHTML(module.props.src || '') + '" placeholder="Pick from the library →"></div>' +
        '<div class="inspector-actions" style="margin-top:9px"><button data-action="pick-image" type="button">🖼 Pick a picture</button></div>' +
        '<div class="field" style="margin-top:9px"><label>Fit</label><select data-prop="fit"><option value=""' + (!module.props.fit ? ' selected' : '') + '>Contain</option><option value="cover"' + (module.props.fit === 'cover' ? ' selected' : '') + '>Cover</option></select></div>' +
        // v24238 — as the box block has them
        '<div class="field-grid" style="margin-top:9px"><div class="field"><label>Corner radius</label><input data-prop="radius" type="number" min="0" max="20" step="0.5" value="' + (Number(module.props.radius) || 0) + '"></div>' +
        '<div class="field"><label>Opacity %</label><input data-prop="opacity" type="number" min="5" max="100" value="' + (Number(module.props.opacity) || 100) + '"></div></div>';
    }
    if (type === 'clock') {
      return '<div class="field-grid"><div class="field"><label>Size</label><input data-prop="size" type="number" min="1" max="12" step="0.2" value="' + (Number(module.props.size) || 3.2) + '"></div>' +
        '<div class="field"><label>Colour</label><input data-prop="color" type="color" value="' + escapeHTML(/^#/.test(module.props.color || '') ? module.props.color : '#ffffff') + '"></div></div>' +
        '<div class="switch-row"><span>Show the date</span>' + switchHTML('clock-date', module.props.showDate !== false) + '</div>' +
        // v24238 — otherwise the language on screen decides (5:35pm, 17:35)
        '<div class="switch-row"><span>24-hour clock in every language</span>' + switchHTML('clock-24', module.props.clock24 === true) + '</div>';
    }
    return '';
  }

  // v24238 — THE CANVAS BACKGROUND (studio-render.js backdropHTML): a colour
  // and a picture from the libraries, under every module
  function canvasFields() {
    const canvas = documentModel.canvas || {};
    const colour = /^#[0-9a-fA-F]{6}$/.test(canvas.background || '') ? canvas.background : '';
    const fits = [['cover', 'Cover'], ['contain', 'Contain'], ['center', 'Centre, actual size'], ['tile', 'Tile']];
    return '<section class="inspector-section"><h3>Background</h3>' +
      '<div class="field-grid"><div class="field"><label>Colour</label><input data-canvas="background" type="color" value="' + escapeHTML(colour || '#061326') + '"></div>' +
      '<div class="field"><label>Picture fit</label><select data-canvas="backgroundFit">' + fits.map(function (fit) { return '<option value="' + fit[0] + '"' + ((canvas.backgroundFit || 'cover') === fit[0] ? ' selected' : '') + '>' + fit[1] + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="field" style="margin-top:9px"><label>Picture</label><input value="' + escapeHTML(canvas.backgroundImage || '') + '" placeholder="None" readonly></div>' +
      '<div class="inspector-actions" style="margin-top:7px"><button data-canvas-action="pick" type="button">🖼 Choose from the libraries</button>' +
      ((colour || canvas.backgroundImage) ? '<button data-canvas-action="clear" type="button">No background (the page shows through)</button>' : '') + '</div></section>';
  }

  function renderInspector() {
    if (view !== 'full') { renderEasyPanel(); return; }
    const module = selectedModule();
    $('#studioSelectedCode').textContent = familyCodes[documentModel.family];
    $('#studioSelectedLabel').textContent = module ? moduleDefinition(module).label : 'Nothing selected';
    let html = '';
    if (!module && selectedTab === 'design') {
      html = '<section class="inspector-section"><h3>Canvas</h3><p style="color:var(--muted);font-size:10px;line-height:1.5">Select a module on the canvas or in the Build pane to edit it. Canvas: ' +
        documentModel.canvas.width + ' × ' + documentModel.canvas.height + '.</p></section>' + canvasFields();
    } else if (selectedTab === 'design') {
      const effective = effectiveModuleById(module.id) || module;
      const layout = effective.layout;
      const stateScene = overrideTargetScene();
      const overridden = !!moduleOverride(module.id);
      const statePill = stateScene
        ? '<div class="state-pill' + (overridden ? ' has-override' : '') + '">State: ' + escapeHTML(stateScene.label) + (overridden ? ' · overridden' : ' · inherits Default') + (overridden ? '<button data-action="clear-override" title="Return this module to its Default design in this state">Reset</button>' : '') + '</div>'
        : '';
      html = statePill + '<section class="inspector-section"><h3>Layout</h3><div class="field-grid">' +
        '<div class="field"><label>X</label><input data-layout="x" inputmode="numeric" value="' + pxFromPercent(layout.x, 'x') + ' px"></div>' +
        '<div class="field"><label>Y</label><input data-layout="y" inputmode="numeric" value="' + pxFromPercent(layout.y, 'y') + ' px"></div>' +
        '<div class="field"><label>Width</label><input data-layout="w" inputmode="numeric" value="' + pxFromPercent(layout.w, 'x') + ' px"></div>' +
        '<div class="field"><label>Height</label><input data-layout="h" inputmode="numeric" value="' + pxFromPercent(layout.h, 'y') + ' px"></div></div>' +
        // v24238 — align on the canvas (the retired Template Designer's six)
        '<div class="field" style="margin-top:9px"><label>Align on the canvas</label><div class="col-toggles">' +
        [['left', '⇤ Left'], ['center', '↔ Centre'], ['right', 'Right ⇥'], ['top', '⤒ Top'], ['middle', '↕ Middle'], ['bottom', 'Bottom ⤓']].map(function (item) {
          return '<button type="button" class="col-chip" data-align="' + item[0] + '">' + item[1] + '</button>';
        }).join('') + '</div></div>' +
        '<div class="switch-row"><span>Show in this state</span>' + switchHTML('enabled', effective.enabled !== false) + '</div>' +
        '<div class="switch-row"><span>Lock aspect ratio</span>' + switchHTML('lockAspect', module.props.lockAspect === true) + '</div>' +
        '<div class="switch-row"><span>Keep inside safe area</span>' + switchHTML('keepSafe', moduleKeepsSafe(module)) + '</div></section>' +
        (!Render.takesSurface(module.type) && !propsFields(effective) ? '' : '<section class="inspector-section"><h3>Appearance</h3>' +
        (!Render.takesSurface(module.type) ? '' : '<div class="field"><label>Surface</label><select data-prop="surface"><option value=""' + (!effective.props.surface ? ' selected' : '') + '>' + (module.type === 'text' || module.type === 'clock' ? 'None' : 'Airline / airport theme') + '</option><option value="glass"' + (effective.props.surface === 'glass' ? ' selected' : '') + '>Glass</option><option value="solid"' + (effective.props.surface === 'solid' ? ' selected' : '') + '>Solid</option></select></div>') +
        (propsFields(effective) ? '<div style="margin-top:9px"></div>' + propsFields(effective) : '') + '</section>') +
        '<section class="inspector-section inspector-actions"><button data-action="duplicate">⧉ Duplicate module</button><button data-action="remove" class="is-danger">' + (stateScene ? 'Hide in this state' : 'Remove from this display') + '</button></section>';
    } else if (selectedTab === 'data') {
      const dataView = dataPresentation();
      html = '<section class="inspector-section"><h3>Data binding</h3><div class="field"><label>Source</label><input value="' + escapeHTML(dataView.label) + '" readonly></div>' +
        '<div class="field" style="margin-top:9px"><label>Airport</label><input value="' + escapeHTML(documentModel.airport.iata + ' · ' + documentModel.airport.siteHost) + '" readonly></div>' +
        '<div class="field" style="margin-top:9px"><label>Access</label><input value="Read only" readonly></div></section>' +
        '<section class="inspector-section"><h3>Live tokens</h3><p style="color:var(--muted);font-size:9px;margin:0 0 8px">Use these in any text property. Click to copy.</p><div class="token-list">' +
        Render.tokenReference().map(function (token) { return '<button class="token-chip" data-token="{' + token + '}">{' + token + '}</button>'; }).join('') + '</div></section>' +
        '<section class="inspector-section"><h3>Connection & fallback</h3><p style="color:var(--muted);font-size:10px;line-height:1.5">' + escapeHTML(dataView.detail) + '</p></section>';
    } else if (selectedTab === 'languages') {
      html = wordsReadiness() + '<section class="inspector-section"><h3>This screen shows ' + languageNames(Render.languagesOf(documentModel)) + '</h3><div class="language-grid">' +
        Schema.LANGUAGES.map(function (language) { return '<button class="language-chip ' + (language.code === previewLanguage ? 'is-active' : '') + '" data-language="' + language.code + '">' + language.code.toUpperCase() + '</button>'; }).join('') +
        '</div><p class="inspector-note">Click one to see the canvas in it, and to write its words. Only the languages of this screen are needed.</p>' +
        '<div class="field"><label>Seconds in each language</label><input data-rotation type="number" min="4" max="60" value="' + (Number(documentModel.languages.rotationSeconds) || 12) + '"></div>' +
        '<p class="inspector-note">A TV shows its languages one after the other, as long as this each.</p></section>';
    } else if (!module) {
      html = '<section class="inspector-section"><h3>Motion</h3><p class="inspector-note">Select a module on the canvas to say how it comes on.</p></section>';
    } else {
      const props = (effectiveModuleById(module.id) || module).props;
      const option = function (value, label, now) { return '<option value="' + value + '"' + (String(now) === String(value) ? ' selected' : '') + '>' + label + '</option>'; };
      const kind = props.entrance || '';
      const lasts = [400, 800, 1500].reduce(function (best, ms) { return Math.abs(ms - (Number(props.entranceMs) || 800)) < Math.abs(best - (Number(props.entranceMs) || 800)) ? ms : best; }, 800);
      html = '<section class="inspector-section"><h3>Motion</h3><div class="field-grid"><div class="field"><label>Comes on</label><select data-prop="entrance">' + option('', 'At once', kind) + option('fade', 'Fading in', kind) + option('slide', 'Sliding up', kind) + '</select></div>' +
        '<div class="field"><label>How fast</label><select data-prop="entranceMs"' + (kind ? '' : ' disabled') + '>' + option(400, 'Quick', lasts) + option(800, 'Normal', lasts) + option(1500, 'Slow', lasts) + '</select></div></div>' +
        '<div class="inspector-actions" style="margin-top:9px"><button data-action="play-motion" type="button"' + (kind ? '' : ' disabled') + '>▶ Play it here</button></div>' +
        '<p class="inspector-note">It plays when the screen starts, and when a state switches this module on. A screen set to show less motion has it there at once.</p></section>';
    }
    $('#studioInspectorBody').innerHTML = html;
    bindInspector(module);
  }

  function bindInspector(module) {
    $$('#studioInspectorBody [data-rotation]').forEach(function (input) {
      input.addEventListener('change', function () {
        documentModel.languages.rotationSeconds = Math.min(60, Math.max(4, Math.round(Number(input.value)) || 12));
        renderCanvas(); renderInspector(); saveDraft();
      });
    });
    $$('.language-chip').forEach(function (button) {
      button.addEventListener('click', function () { previewLanguage = button.dataset.language; renderInspector(); renderCanvas(); });
    });
    $$('#studioInspectorBody [data-word-lang]').forEach(function (button) {
      button.addEventListener('click', function () { previewLanguage = button.dataset.wordLang; renderInspector(); renderCanvas(); });
    });
    $$('#studioInspectorBody [data-fix-word]').forEach(function (button) {
      button.addEventListener('click', function () {
        const parts = button.dataset.fixWord.split('|');
        previewLanguage = parts[1] || previewLanguage;
        if (parts[2]) { stateMode = 'manual'; selectedScene = parts[2]; }
        selectedTab = 'design';
        $$('#studioInspectorTabs button').forEach(function (item) { item.classList.toggle('is-active', item.dataset.tab === 'design'); });
        selectModule(parts[0]);
        renderScenes();
      });
    });
    $$('[data-token]').forEach(function (button) {
      button.addEventListener('click', function () {
        const token = button.dataset.token;
        const not = function () { toast('The browser did not copy it. Type ' + token + ' in the words.'); };
        if (!navigator.clipboard || !navigator.clipboard.writeText) { not(); return; }
        navigator.clipboard.writeText(token).then(function () { toast(token + ' copied. Paste it in the words.'); }, not);
      });
    });
    $$('#studioInspectorBody [data-canvas]').forEach(function (input) {
      input.addEventListener('change', function () {
        documentModel.canvas[input.dataset.canvas] = input.value;
        renderCanvas(); renderInspector(); saveDraft();
      });
    });
    $$('#studioInspectorBody [data-canvas-action]').forEach(function (button) {
      button.addEventListener('click', function () {
        if (button.dataset.canvasAction === 'clear') {
          delete documentModel.canvas.background; delete documentModel.canvas.backgroundImage; delete documentModel.canvas.backgroundFit;
          renderCanvas(); renderInspector(); saveDraft('Background removed.');
          return;
        }
        openAssetPicker(function (path) {
          documentModel.canvas.backgroundImage = path;
          if (!documentModel.canvas.backgroundFit) documentModel.canvas.backgroundFit = 'cover';
          renderCanvas(); renderInspector(); saveDraft('Background picture placed.');
        });
      });
    });
    if (!module) return;
    $$('#studioInspectorBody [data-airline]').forEach(function (select) {
      select.addEventListener('change', function () { setAirline(select.value); renderCanvas(); renderInspector(); saveDraft(); });
    });
    bindCounters($('#studioInspectorBody'), module, function (message) { renderCanvas(); renderInspector(); saveDraft(message); });
    $$('#studioInspectorBody [data-align]').forEach(function (button) {
      button.addEventListener('click', function () {
        const effective = effectiveModuleById(module.id) || module;
        commitLayout(module, clampLayout(alignedLayout(effective.layout, button.dataset.align), moduleKeepsSafe(module)));
        renderCanvas(); renderInspector(); saveDraft();
      });
    });
    $$('#studioInspectorBody [data-ad-remove]').forEach(function (button) {
      button.addEventListener('click', function () {
        const effective = effectiveModuleById(module.id) || module;
        const pictures = Render.adPictures(effective.props);
        pictures.splice(Number(button.dataset.adRemove), 1);
        // the last one out in a state whose design has pictures is said
        // (none), so the state shows the ad without them
        commitProp(module, 'images', pictures.length ? pictures : overrideTargetScene() && Render.adPictures(module.props).length ? [] : null);
        renderCanvas(); renderInspector(); saveDraft();
      });
    });
    $$('#studioInspectorBody [data-layout]').forEach(function (input) {
      input.addEventListener('change', function () {
        const axis = input.dataset.layout === 'x' || input.dataset.layout === 'w' ? 'x' : 'y';
        const effective = effectiveModuleById(module.id) || module;
        const next = Object.assign({}, effective.layout);
        next[input.dataset.layout] = percentFromPx(parseFloat(input.value), axis);
        commitLayout(module, clampLayout(next, moduleKeepsSafe(module)));
        renderCanvas(); renderInspector(); saveDraft();
      });
    });
    $$('#studioInspectorBody [data-switch]').forEach(function (control) {
      control.addEventListener('click', function () {
        const key = control.dataset.switch;
        if (key === 'enabled') {
          const effective = effectiveModuleById(module.id) || module;
          commitEnabled(module, effective.enabled === false);
        } else if (key === 'clock-date') {
          const effective = effectiveModuleById(module.id) || module;
          commitProp(module, 'showDate', effective.props.showDate === false);
        } else if (key === 'clock-24') {
          const effective = effectiveModuleById(module.id) || module;
          // off in a state whose design has it on is said (false), so the
          // state can turn it off; otherwise off is the setting gone
          commitProp(module, 'clock24', effective.props.clock24 === true ? (overrideTargetScene() && module.props.clock24 === true ? false : null) : true);
        } else if (key === 'lockAspect') module.props.lockAspect = module.props.lockAspect !== true;
        else if (key === 'keepSafe') {
          module.props.keepSafe = !moduleKeepsSafe(module);
          if (moduleKeepsSafe(module)) commitLayout(module, clampLayout((effectiveModuleById(module.id) || module).layout, true));
        }
        renderModulesPane(); renderCanvas(); renderInspector(); saveDraft();
      });
    });
    $$('#studioInspectorBody [data-prop]').forEach(function (input) {
      input.addEventListener('change', function () {
        if (isWordProp(module, input.dataset.prop)) {
          // the words for the language being edited, beside the others
          const effective = effectiveModuleById(module.id) || module;
          // (a ready message typed over in the main language is another one:
          // its other eight languages go, as in the simple view)
          const words = effective.props[input.dataset.prop];
          const typed = input.value.trim();
          commitProp(module, input.dataset.prop, previewLanguage === mainLanguage() && isReady(words) ? typedWords(words, previewLanguage, typed, true) : wordsWith(words, previewLanguage, typed));
          renderCanvas(); renderInspector(); saveDraft();
          return;
        }
        const value = input.type === 'number' || input.dataset.prop === 'entranceMs' ? Number(input.value) : input.value;
        commitProp(module, input.dataset.prop, value);
        // how it comes on is seen at once (partsSince, studio-render.js)
        if (/^entrance/.test(input.dataset.prop)) { delete partsOn[module.id]; renderInspector(); }
        renderCanvas(); saveDraft();
      });
    });
    $$('#studioInspectorBody [data-col]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        const effective = effectiveModuleById(module.id) || module;
        const columns = Object.assign({}, effective.props.columns);
        columns[chip.dataset.col] = columns[chip.dataset.col] === false;
        commitProp(module, 'columns', columns);
        renderCanvas(); renderInspector(); saveDraft();
      });
    });
    $$('#studioInspectorBody [data-action]').forEach(function (button) {
      button.addEventListener('click', function () {
        const action = button.dataset.action;
        if (action === 'duplicate') { duplicateModule(module); return; }
        if (action === 'play-motion') { delete partsOn[module.id]; renderCanvas(); return; }
        if (action === 'edit-flights') { openFlightsEditor(); return; }
        if (action === 'ad-add-picture') {
          openAssetPicker(function (path) {
            const effective = effectiveModuleById(module.id) || module;
            commitProp(module, 'images', Render.adPictures(effective.props).concat([path]).slice(0, 8));
            renderCanvas(); renderInspector(); saveDraft('Picture added to the ad.');
          });
          return;
        }
        if (action === 'pick-image') {
          openAssetPicker(function (path) { commitProp(module, 'src', path); renderCanvas(); renderInspector(); saveDraft('Image placed.'); });
          return;
        }
        if (action === 'brand-pick') {
          openAssetPicker(function (path) { documentModel.brand.logo = path; renderCanvas(); renderInspector(); saveDraft('Airport logo updated.'); });
          return;
        }
        if (action === 'brand-upload') { $('#brandLogoFile').click(); return; }
        if (action === 'brand-clear') {
          documentModel.brand.logo = '';
          renderCanvas(); renderInspector(); saveDraft('Logo removed — the Orion mark is back.');
          return;
        }
        if (action === 'clear-override') {
          clearOverride(module.id);
          renderModulesPane(); renderCanvas(); renderInspector(); saveDraft('State override cleared.');
          return;
        }
        removeModule(module);
      });
    });
    const logoFile = $('#brandLogoFile');
    if (logoFile) logoFile.addEventListener('change', function () {
      const file = logoFile.files && logoFile.files[0];
      logoFile.value = '';
      if (!file) return;
      if (file.size > 400 * 1024) { toast('Keep the logo under 400 KB — this one is ' + Math.round(file.size / 1024) + ' KB.'); return; }
      // v24237 — a picture goes to the media library and the design keeps
      // its address: never the picture itself pasted into the design
      uploadPicture(file, documentModel.airport.iata + ' logo').then(function (address) {
        if (!address) return;
        documentModel.brand.logo = address;
        renderCanvas(); renderInspector(); saveDraft('The logo is on the screen.');
      });
    });
  }

  // THE NAME UNDER A PICTURE, as a person reads it: the files are named for the
  // boards (a code, a size, a running number, the words of the trade).
  const PICTURE_NAMES = { 'adverttfs': 'Air Canada map', 'airnova spread': 'Air Nova pages', 'CDNDC10': 'Canadian DC-10', 'met hero on va vous mr p': 'Mr. Porter on a cloud', 'met mr porter drink': 'Mr. Porter with a drink' };
  const FILE_WORDS = [[/[_\s-]+/g, ' '], [/\.(svg|png|jpe?g|webp|gif)$/i, ''], [/\s*\d{2,5} ?[x×] ?\d{2,5}( ?px)?\b/gi, ''], [/^\d{3} (?=[A-Z])/, ''], [/ \d{5,}$/, ''], [/ (rgb|cmyk)\b.*$|@\S+/i, '']];
  const LOGO_WORDS = [[/ wordmark\b/gi, ' name'], [/ colou?r$/i, ', in colour'], [/ mono(chrome)?$/i, ', one colour'], [/(?: monochrome)? (light|dark|black|white)$/i, function (all, word) { return ', ' + word.toLowerCase(); }]];
  function pictureName(item) {
    const raw = String(item.name || ''), tidy = function (text, word) { return text.replace(word[0], word[1]); };
    if (Object.prototype.hasOwnProperty.call(PICTURE_NAMES, raw)) return PICTURE_NAMES[raw];
    const airline = /^(airline|livery)$/.test(item.category || '') && /^[A-Z0-9]{2}( |$)/.test(raw) && (window.FIDS_SHARED_AIRLINE || {})[raw.slice(0, 2)];
    const name = FILE_WORDS.reduce(tidy, airline ? airline + raw.slice(2) : raw).trim().replace(/(^| )([a-z]+)(?![a-z])/g, function (all, space, word, at) {
      return at && /^(of|the|and|on|by|with|de|la|le|in|a)$/.test(word) ? all : space + word.charAt(0).toUpperCase() + word.slice(1);
    });
    return (LOGO_WORDS.reduce(tidy, name) || 'Picture') + (airline && item.category === 'livery' ? ', tail' : '');
  }

  // A TILE ON WHICH THE PICTURE CAN BE SEEN. Logos are white, black or red, and
  // one grey tile hides some of them: of three tiles the first on which nearly
  // all of the picture stands out, else the one that shows most of it. A file
  // that is a black or a white square and nothing else shows nothing on a TV
  // either: one of those that come with the site is left out.
  const TILES = [[102, 118, 140], [27, 39, 56], [255, 255, 255]];
  function light(colour) {
    return [0.2126, 0.7152, 0.0722].reduce(function (sum, part, index) { const value = colour[index] / 255; return sum + part * (value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4)); }, 0);
  }
  function tileFor(dots) {
    const seen = TILES.map(function () { return 0; });
    let solid = 0, blank = true;
    for (let at = 0; at < dots.length; at += 4) {
      if (dots[at + 3] < 128) { blank = false; continue; }
      const colour = [dots[at], dots[at + 1], dots[at + 2]], own = light(colour), sum = colour[0] + colour[1] + colour[2];
      if (sum > 12 && sum < 753) blank = false;
      solid += 1;
      TILES.forEach(function (tile, index) { const other = light(tile); if ((Math.max(own, other) + 0.05) / (Math.min(own, other) + 0.05) >= 2) seen[index] += 1; });
    }
    const good = seen.findIndex(function (count) { return count >= solid * 0.9; });
    return { blank: !!solid && blank, tile: 'rgb(' + TILES[good !== -1 ? good : seen.indexOf(Math.max.apply(null, seen))].join(',') + ')' };
  }
  function showOnTile(picture, ours) {
    const width = picture.naturalWidth || 48, height = picture.naturalHeight || 48, fit = Math.min(48 / width, 48 / height);
    const canvas = document.createElement('canvas'), w = canvas.width = Math.max(1, Math.round(width * fit)), h = canvas.height = Math.max(1, Math.round(height * fit));
    let found;
    // a picture of another site cannot be looked at: it keeps the grey tile
    try { const pen = canvas.getContext('2d'); pen.drawImage(picture, 0, 0, w, h); found = tileFor(pen.getImageData(0, 0, w, h).data); } catch (error) { return; }
    picture.style.background = found.tile;
    if (found.blank && !ours) picture.closest('button').hidden = true;
  }

  // (allowed: which addresses fit, for a part of a real board)
  function openAssetPicker(onPick, requestedQuery, allowed) {
    const query = String(requestedQuery || '').trim().toLowerCase();
    function body() {
      if (!assetManifest || !Array.isArray(assetManifest.items)) return '<div class="section-empty">' + 'Loading the pictures…' + '</div>';
      const items = assetManifest.items.filter(function (item) {
        if (item.category === 'weather') return false;
        // a film in the library is not a picture: it showed as an empty tile
        if (!/\.(svg|png|jpe?g|webp|gif)$/i.test(item.path)) return false;
        if (allowed && !allowed(item.path)) return false;
        if (!query) return true;
        return [pictureName(item), item.name, item.file, item.iata, item.group, item.category].some(function (value) { return String(value || '').toLowerCase().includes(query); });
      }).slice(0, 60);
      const library = (mediaLibrary || []).filter(function (item) {
        if (allowed && !allowed(item.url)) return false;
        if (!query) return true;
        return [item.label, item.category].some(function (value) { return String(value || '').toLowerCase().includes(query); });
      }).slice(0, 30);
      if (!items.length && !library.length) return '<div class="section-empty">' + 'No picture has that word. Try another one.' + '</div>';
      // the whole name, on as many lines as it needs
      const tile = function (src, name, ours) {
        return '<button class="picker-item" data-pick-src="' + escapeHTML(src) + '"' + (ours ? ' data-ours' : '') + ' title="' + escapeHTML(name) + '"><img src="' + escapeHTML(src) + '" loading="lazy" alt=""><small style="white-space:normal;overflow-wrap:anywhere">' + escapeHTML(name) + '</small></button>';
      };
      const group = function (title, tiles) { return tiles.length ? '<h3 class="picker-heading">' + title + '</h3><div class="picker-grid">' + tiles.join('') + '</div>' : ''; };
      return group('Your pictures', library.map(function (item) { return tile(item.url, pictureName({ name: item.label || item.category }), true); })) +
        group('Pictures and logos that come with it', items.map(function (item) { return tile(item.path, pictureName(item)); }));
    }
    $('#studioDialogContent').innerHTML = '<h2 class="dialog-title">Pick a picture</h2><p class="dialog-copy">Type a word to search, then click the picture you want.</p>' +
      '<label class="asset-search" style="display:block;margin-bottom:12px"><input id="pickerSearch" type="search" value="' + escapeHTML(requestedQuery || '') + '" placeholder="Search logos, backgrounds, advertising…" style="width:100%"></label>' +
      (cloud.role === 'admin' ? '<button type="button" class="easy-button" id="pickerUpload" style="margin-bottom:12px">＋ Use a picture from this computer</button>' : '') +
      '<div id="pickerBody">' + body() + '</div>';
    $('#pickerBody').addEventListener('load', function (event) { showOnTile(event.target, event.target.closest('[data-ours]')); }, true);
    if (!$('#studioDialog').open) $('#studioDialog').showModal();
    const search = $('#pickerSearch');
    search.addEventListener('input', function () {
      openAssetPicker(onPick, search.value, allowed);
      const next = $('#pickerSearch');
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    });
    if ($('#pickerUpload')) $('#pickerUpload').addEventListener('click', function () {
      pictureFromHere('background', function (address) { $('#studioDialog').close(); onPick(address); });
    });
    $$('[data-pick-src]').forEach(function (button) {
      button.addEventListener('click', function () {
        $('#studioDialog').close();
        onPick(button.dataset.pickSrc);
      });
    });
    readAssets(function () {
      if (!$('#studioDialog').open || !$('#pickerBody')) return;
      const typing = document.activeElement === $('#pickerSearch');
      openAssetPicker(onPick, $('#pickerSearch').value, allowed);
      if (typing) $('#pickerSearch').focus();
    });
  }

  /* ── Flight list editor ────────────────────────────────────────────── */

  const FLIGHT_STATUSES = ['On time', 'Boarding', 'Gate closed', 'Delayed', 'Cancelled', 'Departed', 'En route', 'Arrived'];

  function flightEditorRow(flight) {
    const statusOptions = FLIGHT_STATUSES.map(function (status) {
      return '<option' + (flight.status === status ? ' selected' : '') + '>' + status + '</option>';
    }).join('');
    return '<div class="flt-row">' +
      '<input data-f="flight" value="' + escapeHTML(flight.flight) + '" placeholder="AC 1983" maxlength="12">' +
      '<input data-f="city" value="' + escapeHTML(flight.city) + '" placeholder="Toronto" maxlength="40">' +
      '<input data-f="gate" value="' + escapeHTML(flight.gate) + '" placeholder="4" maxlength="6">' +
      '<input data-f="time" value="' + escapeHTML(flight.time) + '" placeholder="5:30 AM" maxlength="12">' +
      '<select data-f="status">' + statusOptions + '</select>' +
      '<button type="button" class="flt-del" title="Remove this flight">✕</button></div>';
  }

  function openFlightsEditor(options) {
    const settings = options || {};
    const current = localFlights() || baseRows('departures').map(function (row) {
      return { flight: row[0], city: String(row[1]).replace(/\s*\([A-Z]{3}\)$/, ''), gate: row[2], time: row[3], status: row[4] };
    });
    $('#studioDialogContent').innerHTML = '<h2 class="dialog-title">Flight list</h2>' +
      '<p class="dialog-copy">Example flights, to see how the design looks with them: its departures tables, its {tokens} and its state rules. A TV never shows them: it shows the real flights of the airport.</p>' +
      '<div class="flt-head"><span>Flight</span><span>Destination</span><span>Gate</span><span>Time</span><span>Status</span><span></span></div>' +
      '<div class="flt-list" id="fltList">' + current.map(flightEditorRow).join('') + '</div>' +
      '<div class="dialog-actions" style="justify-content:space-between"><span><button class="button button-secondary" id="fltAdd" type="button">＋ Add flight</button> ' +
      '<button class="button button-secondary" id="fltFeed" type="button" title="Clear this list">' + (requestedDataMode === 'pilot' ? 'Use the flights of the airport' : 'Back to the usual examples') + '</button></span>' +
      '<span><button class="button button-secondary" value="close">Cancel</button> <button class="button button-primary" id="fltSave" type="button">Save flights</button></span></div>';
    $('#studioDialog').showModal();
    if (Number.isFinite(settings.focusRow)) {
      const rows = $$('#fltList .flt-row');
      const row = rows[Math.min(settings.focusRow, rows.length - 1)];
      if (row) {
        const target = $('[data-f="' + (settings.focusField || 'flight') + '"]', row) || $('input', row);
        row.scrollIntoView({ block: 'center' });
        if (target) { target.focus(); if (target.select) target.select(); }
      }
    }
    function collect() {
      return $$('#fltList .flt-row').map(function (row) {
        const value = {};
        $$('input,select', row).forEach(function (input) { value[input.dataset.f] = input.value; });
        return Schema.normalizeFlightRow(value);
      }).filter(function (flight) { return flight.flight || flight.city; });
    }
    $('#fltAdd').addEventListener('click', function () {
      if ($$('#fltList .flt-row').length >= 40) { toast('40 flights is the ceiling for one board.'); return; }
      $('#fltList').insertAdjacentHTML('beforeend', flightEditorRow({ flight: '', city: '', gate: '', time: '', status: 'On time' }));
      const rows = $$('#fltList .flt-row');
      $('input', rows[rows.length - 1]).focus();
    });
    $('#fltList').addEventListener('click', function (event) {
      const remove = event.target.closest('.flt-del');
      if (remove) remove.parentElement.remove();
    });
    $('#fltFeed').addEventListener('click', function () {
      documentModel.data.flights = [];
      $('#studioDialog').close();
      renderCanvas(); renderInspector();
      saveDraft(requestedDataMode === 'pilot' ? 'The flights of the airport again.' : 'The usual example flights again.');
    });
    $('#fltSave').addEventListener('click', function () {
      documentModel.data.flights = collect();
      $('#studioDialog').close();
      renderCanvas(); renderInspector();
      saveDraft(documentModel.data.flights.length ? documentModel.data.flights.length + ' example flights on the picture.' : 'The usual example flights again.');
    });
  }

  function duplicateModule(module) {
    const room = makesRoom() ? checkinRoom(documentModel.modules, module.type) : null;
    if (!room && makesRoom() && roomGivers(documentModel.modules).length) { toast(NO_ROOM); return; }
    if (room) moveAll(room.moves);
    const copy = Schema.normalizeModule({
      type: module.type,
      enabled: module.enabled,
      order: topOrder(),
      props: JSON.parse(JSON.stringify(module.props)),
      layout: room ? room.layout : clampLayout({ x: module.layout.x + 2, y: module.layout.y + 2, w: module.layout.w, h: module.layout.h }, moduleKeepsSafe(module))
    }, documentModel.family, documentModel.modules.length);
    documentModel.modules.push(copy);
    selectModule(copy.id);
    saveDraft(view === 'full' ? 'Module duplicated.' : 'Copied.');
  }

  function removeModule(module) {
    const stateScene = overrideTargetScene();
    if (stateScene) {
      commitEnabled(module, false);
      renderModulesPane(); renderCanvas(); renderInspector();
      saveDraft('Hidden in “' + stateScene.label + '” only. Remove it in the Default state to delete it everywhere.');
      return;
    }
    if (makesRoom()) moveAll(checkinClose(documentModel.modules, module));
    documentModel.modules = documentModel.modules.filter(function (item) { return item.id !== module.id; });
    documentModel.scenes.forEach(function (scene) {
      if (scene.overrides) delete scene.overrides[module.id];
    });
    // nothing picked: with the next part picked a second press deleted that one
    selectedModuleId = null;
    renderModulesPane(); renderCanvas(); renderInspector();
    saveDraft(view === 'full' ? 'Module removed from this display.' : 'Deleted. Undo brings it back.');
  }

  function paletteOptions(list) {
    return list.map(function (definition) {
      return '<button class="palette-option" data-add-type="' + definition.type + '"><span class="module-code">' + moduleCode(definition) + '</span><span><strong>' + escapeHTML(definition.label) + '</strong><small>' + escapeHTML(definition.description) + '</small></span></button>';
    }).join('');
  }

  function openModulePalette() {
    const registry = Schema.MODULE_REGISTRY[documentModel.family] || [];
    $('#studioDialogContent').innerHTML = '<h2 class="dialog-title">Add to this display</h2>' +
      '<p class="dialog-copy">Building blocks are free-form — place them anywhere, style them, and use live {tokens}. ' +
      escapeHTML(Schema.DISPLAY_FAMILIES[documentModel.family].label) + ' modules carry their own data contract and fallback behaviour.</p>' +
      '<h3 class="palette-heading">Building blocks</h3><div class="palette-grid">' + paletteOptions(Schema.BUILDING_BLOCKS) + '</div>' +
      '<h3 class="palette-heading">' + escapeHTML(Schema.DISPLAY_FAMILIES[documentModel.family].label) + ' modules</h3><div class="palette-grid">' + paletteOptions(registry) + '</div>';
    $('#studioDialog').showModal();
    $$('[data-add-type]').forEach(function (button) {
      button.addEventListener('click', function () {
        $('#studioDialog').close();
        addModuleOfType(button.dataset.addType);
      });
    });
  }

  function addModuleOfType(type, props) {
    const layout = Schema.moduleLayoutDefaults(documentModel.family, type);
    const occupied = documentModel.modules.some(function (module) { return module.type === type; });
    if (occupied) { layout.x = Math.min(90, layout.x + 4); layout.y = Math.min(90, layout.y + 4); }
    // new words say Welcome in nine languages, as in the simple view: an empty
    // block showed "edit me" here and nothing on a TV
    const start = props || (type === 'text' ? newWords() : {});
    const module = Schema.normalizeModule({ type: type, order: topOrder(), layout: layout, props: start }, documentModel.family, documentModel.modules.length);
    documentModel.modules.push(module);
    selectModule(module.id);
    renderScenes();
    saveDraft('Module added.');
    if (type === 'image' && !module.props.src) {
      openAssetPicker(function (path) { commitProp(module, 'src', path); renderCanvas(); renderInspector(); saveDraft('Image placed.'); });
    }
  }

  // v24278 — ONE STEP FORWARD OR BACK. Every part gets its own place in the
  // order (two parts of the same one had nothing to swap), and the toolbar
  // steps past the next part it can be seen to pass: one that is shown and
  // that it stands on or under.
  function stepInOrder(module, direction, passes) {
    const sorted = documentModel.modules.slice().sort(function (a, b) { return a.order - b.order; });
    const from = sorted.indexOf(module);
    let to = from + direction;
    if (passes) while (sorted[to] && !passes(sorted[to])) to += direction;
    if (!sorted[to]) to = from + direction;
    if (!sorted[to]) return false;
    sorted.splice(from, 1);
    sorted.splice(to, 0, module);
    sorted.forEach(function (item, index) { item.order = index; });
    return true;
  }
  function topOrder() {
    return documentModel.modules.reduce(function (most, module) { return Math.max(most, module.order); }, -1) + 1;
  }

  function shiftSelected(direction) {
    const module = selectedModule();
    if (!module) { toast('Select a module first.'); return; }
    const here = (effectiveModuleById(module.id) || module).layout;
    const moved = stepInOrder(module, direction, function (other) {
      const there = effectiveModuleById(other.id) || other;
      return there.enabled !== false && here.x < there.layout.x + there.layout.w && there.layout.x < here.x + here.w && here.y < there.layout.y + there.layout.h && there.layout.y < here.y + here.h;
    });
    if (!moved) { toast(direction > 0 ? 'It is in front of everything already.' : 'It is behind everything already.'); return; }
    renderModulesPane(); renderCanvas(); saveDraft();
  }

  /* ── Canvas interaction ────────────────────────────────────────────── */

  const pointerState = { mode: null, moduleId: null, handle: '', startX: 0, startY: 0, origin: null, moved: false };
  const doublePress = { id: null, time: 0, x: 0, y: 0 };

  // v24238 — THE SNAP STEP is chosen in the bottom bar (the retired
  // Template Designer offered off, 5, 10, 20 and 50 px); 0.5 % is the
  // Studio's own. Kept in this browser: it is the editor's, not the design's.
  const SNAP_KEY = 'orion_studio_snap:v1';
  const SNAP_STEPS = ['0.5%', 'off', '5', '10', '20', '50'];
  let snapStep = (function () {
    try { const kept = localStorage.getItem(SNAP_KEY); return SNAP_STEPS.indexOf(kept) !== -1 ? kept : '0.5%'; } catch (error) { return '0.5%'; }
  })();
  function snap(value, axis) {
    if (snapStep === 'off') return Math.round(value * 100) / 100;
    if (snapStep === '0.5%') return Math.round(value / 0.5) * 0.5;
    const base = axis === 'y' ? documentModel.canvas.height : documentModel.canvas.width;
    const step = Number(snapStep) / base * 100;
    return Math.round(Math.round(value / step) * step * 100) / 100;
  }

  // v24238 — ALIGNMENT GUIDES while a module is dragged: its left, centre or
  // right (top, middle or bottom) within GUIDE_PULL of the canvas centre or
  // edge, or of another module's edge or centre, goes there, and a line
  // shows where. Only on the canvas being edited; nothing is saved of them.
  const GUIDE_PULL = 0.6;
  function guideLines(axis, movingId) {
    const lines = [0, 50, 100];
    Render.effectiveModules(documentModel, stateMode === 'auto' ? activeSceneId() : selectedScene).forEach(function (other) {
      if (other.id === movingId || other.enabled === false || !other.layout) return;
      const start = axis === 'x' ? other.layout.x : other.layout.y;
      const size = axis === 'x' ? other.layout.w : other.layout.h;
      lines.push(start, start + size / 2, start + size);
    });
    return lines;
  }
  function pullToGuide(start, size, axis, movingId) {
    let best = null;
    guideLines(axis, movingId).forEach(function (line) {
      [0, size / 2, size].forEach(function (offset) {
        const distance = Math.abs(start + offset - line);
        if (distance <= GUIDE_PULL && (!best || distance < best.distance)) best = { distance: distance, start: Math.round((line - offset) * 100) / 100, line: line };
      });
    });
    return best;
  }
  function showGuides(guides) {
    const canvas = $('#studioCanvas');
    ['x', 'y'].forEach(function (axis) {
      let line = canvas.querySelector('.cm-guide-' + axis);
      const at = guides && guides[axis];
      if (at == null) { if (line) line.remove(); return; }
      if (!line) {
        line = document.createElement('i');
        line.className = 'cm-guide-' + axis;
        line.setAttribute('aria-hidden', 'true');
        line.style.cssText = 'position:absolute;z-index:300;pointer-events:none;background:#f43f5e;' + (axis === 'x' ? 'top:0;bottom:0;width:1px' : 'left:0;right:0;height:1px');
        canvas.appendChild(line);
      }
      if (axis === 'x') line.style.left = at + '%'; else line.style.top = at + '%';
    });
  }

  // v24238 — where the six align buttons put a module on the canvas (the
  // safe area, when kept, is applied after: clampLayout)
  function alignedLayout(layout, where) {
    const next = Object.assign({}, layout);
    if (where === 'left') next.x = 0;
    if (where === 'center') next.x = (100 - next.w) / 2;
    if (where === 'right') next.x = 100 - next.w;
    if (where === 'top') next.y = 0;
    if (where === 'middle') next.y = (100 - next.h) / 2;
    if (where === 'bottom') next.y = 100 - next.h;
    return next;
  }

  function applyPointerLayout(layout) {
    // the part, and the frame above the picture that shows it is picked
    $$('#studioCanvas .canvas-module[data-module-id="' + pointerState.moduleId + '"], #studioCanvas .cm-frame').forEach(function (element) {
      element.style.left = layout.x + '%';
      element.style.top = layout.y + '%';
      element.style.width = layout.w + '%';
      element.style.height = layout.h + '%';
    });
    $$('#studioInspectorBody [data-layout]').forEach(function (input) {
      const axis = input.dataset.layout === 'x' || input.dataset.layout === 'w' ? 'x' : 'y';
      input.value = pxFromPercent(layout[input.dataset.layout], axis) + ' px';
    });
  }

  function pointerLayout(event) {
    const rect = $('#studioCanvas').getBoundingClientRect();
    const deltaX = (event.clientX - pointerState.startX) / rect.width * 100;
    const deltaY = (event.clientY - pointerState.startY) / rect.height * 100;
    const origin = pointerState.origin;
    const module = moduleById(pointerState.moduleId);
    let layout = Object.assign({}, origin);
    pointerState.guides = null;
    if (pointerState.mode === 'drag') {
      layout.x = snap(origin.x + deltaX, 'x');
      layout.y = snap(origin.y + deltaY, 'y');
      const guideX = pullToGuide(layout.x, layout.w, 'x', pointerState.moduleId);
      const guideY = pullToGuide(layout.y, layout.h, 'y', pointerState.moduleId);
      if (guideX) layout.x = guideX.start;
      if (guideY) layout.y = guideY.start;
      pointerState.guides = { x: guideX ? guideX.line : null, y: guideY ? guideY.line : null };
    } else {
      const handle = pointerState.handle;
      if (handle.indexOf('e') !== -1) layout.w = snap(origin.w + deltaX, 'x');
      if (handle.indexOf('s') !== -1) layout.h = snap(origin.h + deltaY, 'y');
      if (handle.indexOf('w') !== -1) { layout.x = snap(origin.x + deltaX, 'x'); layout.w = snap(origin.w - deltaX, 'x'); }
      if (handle.indexOf('n') !== -1) { layout.y = snap(origin.y + deltaY, 'y'); layout.h = snap(origin.h - deltaY, 'y'); }
      if (module && module.props.lockAspect && origin.h > 0) {
        const ratio = origin.w / origin.h;
        if (handle === 'n' || handle === 's') layout.w = layout.h * ratio;
        else layout.h = layout.w / ratio;
      }
    }
    return clampLayout(layout, module ? moduleKeepsSafe(module) : true);
  }

  function onCanvasPointerDown(event) {
    if (event.button !== 0) return;
    if (event.target.closest('.cm-edit-pill')) {
      leaveAutoForEditing();
      openFlightsEditor();
      return;
    }
    const handle = event.target.closest('.cm-handle');
    const moduleElement = event.target.closest('.canvas-module, .cm-frame');
    if (!moduleElement) {
      if (selectedModuleId) { selectedModuleId = null; renderModulesPane(); renderCanvas(); renderInspector(); }
      return;
    }
    const id = moduleElement.dataset.moduleId || moduleElement.dataset.frame;
    const now = Date.now();
    const isDouble = doublePress.id === id && now - doublePress.time < 450 &&
      Math.abs(event.clientX - doublePress.x) < 8 && Math.abs(event.clientY - doublePress.y) < 8;
    doublePress.id = id; doublePress.time = now; doublePress.x = event.clientX; doublePress.y = event.clientY;
    const moduleForDouble = moduleById(id);
    if (isDouble && moduleForDouble) {
      doublePress.time = 0;
      // after the browser is done with this press: it takes the cursor out of
      // the field the double click has just put it in
      const pressed = event.target;
      setTimeout(function () { moduleDoubleClick(moduleForDouble, pressed); }, 0);
      return;
    }
    leaveAutoForEditing();
    if (id !== selectedModuleId) selectModule(id);
    const module = moduleById(id);
    if (!module) return;
    const effective = effectiveModuleById(id) || module;
    pointerState.mode = handle ? 'resize' : 'pending';
    pointerState.handle = handle ? handle.dataset.handle : '';
    pointerState.moduleId = id;
    pointerState.startX = event.clientX;
    pointerState.startY = event.clientY;
    pointerState.origin = Object.assign({}, effective.layout);
    pointerState.moved = false;
    $('#studioCanvas').setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function onCanvasPointerMove(event) {
    if (!pointerState.mode) return;
    if (pointerState.mode === 'pending') {
      if (Math.abs(event.clientX - pointerState.startX) + Math.abs(event.clientY - pointerState.startY) < 4) return;
      pointerState.mode = 'drag';
    }
    pointerState.moved = true;
    applyPointerLayout(pointerLayout(event));
    showGuides(pointerState.guides);
  }

  function onCanvasPointerUp(event) {
    if (!pointerState.mode) return;
    const module = moduleById(pointerState.moduleId);
    if (module && pointerState.moved) {
      commitLayout(module, pointerLayout(event));
      saveDraft();
    }
    pointerState.mode = null;
    pointerState.moduleId = null;
    renderCanvas();
    renderInspector();
  }

  function onKeyDown(event) {
    if (view === 'start' || anyWindowOpen()) return;
    const tag = (event.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target.isContentEditable) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
      return;
    }
    if (onBoard()) { boardEditor.key(event); return; }
    const module = selectedModule();
    if (!module) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      duplicateModule(module);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      removeModule(module);
      return;
    }
    const step = event.shiftKey ? 2 : 0.5;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!moves[event.key]) return;
    event.preventDefault();
    leaveAutoForEditing();
    const effective = effectiveModuleById(module.id) || module;
    const was = JSON.stringify(effective.layout);
    commitLayout(module, clampLayout({
      x: effective.layout.x + moves[event.key][0],
      y: effective.layout.y + moves[event.key][1],
      w: effective.layout.w,
      h: effective.layout.h
    }, moduleKeepsSafe(module)));
    if (JSON.stringify((effectiveModuleById(module.id) || module).layout) === was) { toast('It is at the edge of the screen already.'); return; }
    renderCanvas(); renderInspector();
    saveDraft();
  }

  /* ── Full-screen preview ───────────────────────────────────────────── */

  function openLivePreview() {
    if (onBoard()) { boardEditor.wholeScreen(); return; }
    const overlay = document.createElement('div');
    overlay.className = 'studio-preview-overlay';
    const ratio = documentModel.canvas.width / documentModel.canvas.height;
    const line = view === 'full'
      ? 'Protected preview · ' + escapeHTML(documentModel.airport.iata) + ' · ' + escapeHTML(dataPresentation().label) + ' — press Esc or click to close'
      : 'Press Esc or click to close';
    overlay.innerHTML = '<div class="studio-preview-frame" style="aspect-ratio:' + documentModel.canvas.width + ' / ' + documentModel.canvas.height +
      ';--canvas-w:' + documentModel.canvas.width + ';width:min(94vw, calc(88vh * ' + ratio.toFixed(4) + '))" data-direction="' + renderContext().direction + '"></div>' +
      '<p>' + line + '</p>';
    const shown = renderContext({ editing: false, selectedId: null, showGrid: false, showSafe: false });
    shown.since = Render.partsSince({}, documentModel, shown.scene, shown.nowMs);
    overlay.firstChild.innerHTML = Render.canvasHTML(documentModel, shown);
    // v24278 — the whole screen when the browser gives it. The browser takes
    // that Esc for itself, so leaving the whole screen closes the preview too.
    let whole = false;
    const onWhole = function () {
      if (document.fullscreenElement === overlay) { whole = true; Render.fitText(overlay.firstChild); }
      else if (whole) close();
    };
    function close() {
      document.removeEventListener('fullscreenchange', onWhole);
      if (document.fullscreenElement === overlay) { try { document.exitFullscreen().catch(function () {}); } catch (error) {} }
      overlay.remove();
    }
    overlay.closePreview = close;   // Esc closes it too (stepBack)
    overlay.addEventListener('click', close);
    document.addEventListener('fullscreenchange', onWhole);
    document.body.appendChild(overlay);
    Render.fitText(overlay.firstChild);
    if (overlay.requestFullscreen) { try { overlay.requestFullscreen().catch(function () {}); } catch (error) {} }
  }

  /* ── Sections, dialogs, publish (workspaces) ───────────────────────── */

  function render() {
    $('#studioName').value = documentModel.name;
    $('#easyName').value = documentModel.name;
    $('#studioFamilyTitle').textContent = familyTitles[documentModel.family];
    $('#studioFormat').textContent = documentModel.canvas.width + ' × ' + documentModel.canvas.height;
    $('#studioSiteStatus').textContent = languageNames(Render.languagesOf(documentModel)) + ' · ' + documentModel.airport.iata + ' · ' + documentModel.airport.siteHost;
    updateDataStatus();
    renderFamilies(); renderModulesPane(); renderScenes(); renderCanvas(); renderInspector();
  }

  let openedSection = '';
  // the tools of the canvas go with the canvas (css .has-tools-away): a press
  // on Text while a section was open changed a picture nobody saw
  function showSection() {
    $('#studioSectionView').hidden = false;
    $('.studio-workspace').classList.add('has-section');
    $('#studioApp').classList.add('has-tools-away');
  }
  function closeSection() {
    openedSection = '';
    $('.studio-workspace').classList.remove('has-section');
    $('#studioApp').classList.remove('has-tools-away');
    $('#studioSectionView').hidden = true;
    $('#studioSectionView').innerHTML = '';
    $$('.rail-item').forEach(function (item) { item.classList.toggle('is-active', item.dataset.section === 'studio'); });
  }

  function openSection(section) {
    if (section === 'studio') { closeSection(); return; }
    openedSection = section;
    if (section === 'templates') { renderTemplateWorkspace('all'); return; }
    if (section === 'assets') { renderAssetWorkspace('airline'); return; }
    if (section === 'displays') { renderDisplaysWorkspace(); return; }
    if (section === 'live') { renderLiveWorkspace(); return; }
  }

  function sectionShell(title, description, actions) {
    return '<header class="section-header"><div><h1>' + escapeHTML(title) + '</h1><p>' + escapeHTML(description) + '</p></div><div class="section-actions"><button class="section-button" id="sectionBack">← Studio</button>' + (actions || '') + '</div></header>';
  }

  function loadDocuments() {
    try {
      const all = JSON.parse(localStorage.getItem(Schema.airportStorageKey(Schema.STORAGE_KEY, documentModel.airport)) || '{}') || {};
      return Object.keys(all).map(function (key) { return all[key]; });
    } catch (error) { return []; }
  }

  function writeDocuments(list) {
    const all = {};
    list.forEach(function (entry) { all[entry.id] = entry; });
    try { localStorage.setItem(Schema.airportStorageKey(Schema.STORAGE_KEY, documentModel.airport), JSON.stringify(all)); } catch (error) {}
  }

  function adoptDocument(next, message) {
    if (boardEditor) boardEditor.fresh();
    sendWaitingSave();
    documentModel = wordsToMaps(next);
    selectedModuleId = firstPick();
    selectedScene = 'default';
    stateMode = 'manual';
    previewLanguage = documentModel.languages.primary;
    historyUndo = []; historyRedo = []; historySnapshot = documentSnapshot(); updateHistoryButtons();
    persistDraft();
    closeSection();
    // a design on the real board has one view (More tools is for the others)
    if (view === 'full' && onBoard()) showView('simple'); else render();
    updateSaveState();
    if (message && view !== 'start') toast(message);
  }

  function renderTemplateWorkspace(filter) {
    const selected = filter || 'all';
    const iata = documentModel.airport.iata;
    // v24237 — the designs of the airport (kept on the server) and the ones
    // still only in this browser, in one list
    const local = loadDocuments();
    const localIds = {};
    local.forEach(function (entry) { localIds[entry.id] = true; });
    const remote = Object.keys(cloud.docs).filter(function (id) { return !localIds[id]; }).map(function (id) {
      const entry = cloud.docs[id];
      return { id: id, name: entry.name, family: entry.family, updatedAt: entry.updatedAt ? new Date(entry.updatedAt).toISOString() : '', remote: true };
    });
    const documents = local.concat(remote).sort(function (a, b) { return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); });
    const publishedCount = Object.keys(cloud.docs).filter(function (id) { return cloud.docs[id].published; }).length;
    const filteredDocuments = documents.filter(function (entry) { return selected === 'all' || entry.family === selected; });
    const starters = templateCatalog.filter(function (template) { return selected === 'all' || template.family === selected; });
    const view = $('#studioSectionView');
    view.innerHTML = sectionShell('Documents & templates', 'Every display designed for ' + iata + ' — reopen, duplicate, publish, or start fresh.', '<button class="section-button primary" id="newTemplate">＋ New display</button>') +
      cloudNotice() +
      '<div class="section-stats"><div class="section-stat"><small>Saved for ' + escapeHTML(iata) + '</small><strong>' + Object.keys(cloud.docs).length + '</strong></div><div class="section-stat"><small>Published</small><strong>' + publishedCount + '</strong></div><div class="section-stat"><small>Only in this browser</small><strong>' + local.filter(function (entry) { return !cloud.docs[entry.id]; }).length + '</strong></div><div class="section-stat"><small>Airport site</small><strong>' + escapeHTML(iata) + '</strong></div></div>' +
      '<div class="section-tabs">' + [['all','All'],['fids','FIDS'],['gids','GIDS'],['bids','BIDS'],['checkin','Check-in'],['baggage','Baggage Ops']].map(function (item) { return '<button data-template-filter="' + item[0] + '" class="' + (item[0] === selected ? 'is-active' : '') + '">' + item[1] + '</button>'; }).join('') + '</div>' +
      (filteredDocuments.length ? '<div class="display-table" style="margin-bottom:22px">' + filteredDocuments.map(function (entry) {
        const family = Schema.DISPLAY_FAMILIES[entry.family];
        const saved = cloud.docs[entry.id];
        const release = saved && saved.published;
        const current = entry.id === documentModel.id;
        const where = saved
          ? (release ? '<span class="status-chip is-online"><i></i>v' + release.version + ' published</span>' : '<span class="status-chip is-staged"><i></i>Saved for ' + escapeHTML(iata) + '</span>')
          : '<span class="status-chip is-legacy"><i></i>Only in this browser</span>';
        return '<div class="display-row"><div><h3>' + escapeHTML(entry.name || 'Untitled display') + (current ? ' <span class="family-chip">open now</span>' : '') + '</h3><small>Updated ' + (entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : '—') + '</small></div>' +
          '<span class="display-meta">' + (entry.remote ? 'On the server' : ((entry.scenes || []).length || 0) + ' states · ' + ((entry.modules || []).length || 0) + ' modules') + '</span>' +
          '<span class="family-chip">' + (family ? family.label : escapeHTML(entry.family)) + '</span>' +
          '<span class="display-meta">' + (entry.canvas ? entry.canvas.width + ' × ' + entry.canvas.height : '') + '</span>' +
          where +
          '<span class="display-actions">' +
          (release ? '<a class="player-link" href="' + escapeHTML(playAddress(entry.id, entry.family, entry.base || (cloud.docs[entry.id] || {}).base)) + '" target="_blank" rel="noopener">▶ Play</a>' : '') +
          (!saved && cloud.canChange ? '<button class="assign" data-save-document="' + escapeHTML(entry.id) + '">Save to the airport</button>' : '') +
          '<button class="assign" data-open-document="' + escapeHTML(entry.id) + '"' + (current ? ' disabled title="Already open"' : '') + '>Open</button>' +
          '<button data-copy-document="' + escapeHTML(entry.id) + '">Duplicate</button>' +
          (saved && !cloud.canChange ? '' : '<button data-delete-document="' + escapeHTML(entry.id) + '"' + (current ? ' disabled title="Close it first by opening another document"' : '') + '>Delete</button>') +
          '</span></div>';
      }).join('') + '</div>' : '<div class="section-empty" style="margin-bottom:22px">No saved documents for this filter yet — start from a starter below.</div>') +
      '<h2 style="margin:0 0 12px;font-size:16px">Starters</h2>' +
      '<div class="template-grid">' + starters.map(function (template) { return '<article class="template-card"><div class="template-picture">' + pictureOf(templateDocument(template)) + '</div><div class="template-info"><h2>' + escapeHTML(template.name) + '</h2><p>' + escapeHTML(template.format + ' · ' + template.description) + '</p><div class="template-meta"><span>Creates a new document</span><button data-use-template="' + template.id + '">Use starter →</button></div></div></article>'; }).join('') + '</div>';
    showSection();
    $('#sectionBack').addEventListener('click', closeSection);
    bindCloudNotice(function () { renderTemplateWorkspace(selected); });
    $$('.template-picture .scene-thumb').forEach(function (thumb) { Render.fitText(thumb); });
    $('#newTemplate').addEventListener('click', function () {
      startFresh(Schema.newDocument({ airport: airportContext, family: 'fids', name: documentModel.airport.iata + ' Untitled display' }), 'New display created.');
    });
    $$('[data-template-filter]').forEach(function (button) { button.addEventListener('click', function () { renderTemplateWorkspace(button.dataset.templateFilter); }); });
    $$('[data-use-template]').forEach(function (button) { button.addEventListener('click', function () {
      const template = templateCatalog.find(function (item) { return item.id === button.dataset.useTemplate; });
      if (!template) return;
      startFresh(templateDocument(template), template.id === 'blank' ? 'Blank canvas ready — press ＋ to start building.' : 'Starter copied into a new document.');
    }); });
    $$('[data-save-document]').forEach(function (button) { button.addEventListener('click', function () {
      const entry = loadDocuments().find(function (item) { return item.id === button.dataset.saveDocument; });
      if (!entry) return;
      button.disabled = true;
      cloudSave(wordsToMaps(Schema.normalizeDocument(entry))).then(function (ok) {
        if (ok) toast('“' + (entry.name || 'Untitled display') + '” is saved for ' + iata + '.');
        renderTemplateWorkspace(selected);
      });
    }); });
    $$('[data-open-document]').forEach(function (button) { button.addEventListener('click', function () {
      fetchDocument(button.dataset.openDocument).then(function (entry) {
        if (entry) adoptDocument(entry, 'Opened “' + (entry.name || 'Untitled display') + '”.');
      });
    }); });
    $$('[data-copy-document]').forEach(function (button) { button.addEventListener('click', function () {
      fetchDocument(button.dataset.copyDocument).then(function (entry) {
        if (!entry) return;
        const copy = Schema.normalizeDocument(JSON.parse(JSON.stringify(entry)));
        copy.id = newId();
        copy.name = (entry.name || 'Untitled display') + ' copy';
        copy.updatedAt = new Date().toISOString();
        writeDocuments(loadDocuments().concat([copy]));
        const done = function () { renderTemplateWorkspace(selected); toast('Duplicated as “' + copy.name + '”.'); };
        if (cloud.canChange) cloudSave(copy).then(done); else done();
      });
    }); });
    $$('[data-delete-document]').forEach(function (button) { button.addEventListener('click', function () {
      const id = button.dataset.deleteDocument;
      const entry = documents.find(function (item) { return item.id === id; }) || {};
      const dropLocal = function () {
        writeDocuments(loadDocuments().filter(function (item) { return item.id !== id; }));
        const published = readPublished();
        if (published[id]) {
          delete published[id];
          try { localStorage.setItem(publishedStorageKey(), JSON.stringify(published)); } catch (error) {}
        }
      };
      if (!cloud.docs[id]) {
        if (!window.confirm('Delete “' + (entry.name || 'Untitled display') + '”? It is only in this browser, so it cannot be brought back.')) return;
        dropLocal();
        renderTemplateWorkspace(selected);
        toast('Document deleted.');
        return;
      }
      if (!window.confirm('Delete “' + (entry.name || 'Untitled display') + '” for ' + iata + '? Its published versions go too, and a TV that plays it goes back to its normal board.')) return;
      api('DELETE', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(id)).then(function (answer) {
        if (answer.status !== 200) { toast(cloudRefusal(answer, 'Not deleted')); return; }
        delete cloud.docs[id];
        dropLocal();
        renderTemplateWorkspace(selected);
        toast('Deleted for ' + iata + '. Its TVs go back to their normal board.');
      });
    }); });
  }

  // v24278 — THE ASSETS SECTION: the pictures of the site and the ones
  // uploaded to the media library, by kind. A click puts one on the screen as
  // an image block; an Admin adds one from this computer. Films are left out:
  // a design shows pictures (its adverts take them in turn).
  const PICTURE_FILE = /\.(svg|png|jpe?g|webp|gif)$/i;
  const ASSET_KINDS = [['uploaded', 'Uploaded pictures'], ['brand', 'Orion logos'], ['airline', 'Airline logos'], ['background', 'Backgrounds'], ['ad', 'Advertisements'], ['hotel', 'Hotels'], ['livery', 'Liveries'], ['symbol', 'Symbols'], ['weather', 'Weather'], ['misc', 'Other']];
  // where an upload of each kind goes in the media library (the server's four)
  const UPLOAD_KINDS = { airline: 'airline-logo', background: 'background', ad: 'ads', hotel: 'ads', brand: 'airport-logo' };

  function assetsOf(kind) {
    if (kind === 'uploaded') return (mediaLibrary || []).map(function (item) { return { path: item.url, name: item.label || item.category || 'Picture', group: item.category || '' }; });
    return (assetManifest && assetManifest.items || []).filter(function (item) { return item.category === kind && PICTURE_FILE.test(item.path); });
  }

  function readAssets(done) {
    if (!assetManifest) fetch('../assets/asset-manifest.json').then(function (response) { return response.json(); }).then(function (manifest) { assetManifest = manifest; done(); }).catch(function () { toast('The pictures of the site could not be read. Try again.'); });
    if (!mediaLibrary) readLibrary().then(done);
  }

  // the pictures of the media library, read once (and again after an upload)
  let libraryAsked = null;
  function readLibrary() {
    if (!mediaLibrary || !libraryAsked) {
      mediaLibrary = [];
      libraryAsked = api('GET', '/api/media-library').then(function (answer) {
        mediaLibrary = (Array.isArray(answer.data.items) ? answer.data.items : []).filter(function (item) {
          return item && item.type === 'image' && typeof item.url === 'string' && PICTURE_FILE.test(item.url);
        });
        return mediaLibrary;
      });
    }
    return libraryAsked;
  }

  // v24283 — the videos of the media library (MP4 or WebM), for the bottom of
  // the flight list: read again each time they are asked for, so one sent a
  // moment ago is there
  function readVideos() {
    return api('GET', '/api/media-library').then(function (answer) {
      return (Array.isArray(answer.data && answer.data.items) ? answer.data.items : []).filter(function (item) {
        return item && item.type === 'video' && typeof item.url === 'string' && /^https:\/\/[^?#]+\.(mp4|webm)$/i.test(item.url);
      });
    }, function () { return []; });
  }
  // a video of this computer, put in the media library (an Admin) the way an
  // advert is (no route of its own): `then` gets its address
  const VIDEO_MB = 100;
  function videoFromHere(then) {
    if (!cloud.signedIn) { toast('Sign in first. Then you can add a video.'); return; }
    if (cloud.role !== 'admin') { toast('Only an Admin can add a video. Ask an Admin, then pick it here.'); return; }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/mp4,video/webm';
    input.hidden = true;
    input.id = 'studioVideoFile';
    const old = $('#studioVideoFile');
    if (old) old.remove();
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      const type = file.type || '';
      if (!/^video\/(mp4|webm)$/.test(type)) { toast('A video is an MP4 or WebM file.'); return; }
      if (file.size > VIDEO_MB * 1024 * 1024) { toast('A video can be ' + VIDEO_MB + ' MB at most.'); return; }
      toast('Sending the video… A large one takes a few minutes.');
      api('POST', '/api/media-library/upload?category=ads&label=' + encodeURIComponent(file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 80)), file, type).then(function (answer) {
        if (answer.status !== 200 || !answer.data.item || !answer.data.item.url) { toast(cloudRefusal(answer, 'Not uploaded')); return; }
        toast('The video is in the library.');
        then(answer.data.item.url);
      });
    });
    input.click();
  }

  // a picture of this computer, put in the media library (an Admin): `then`
  // gets its address. Anyone else is told what to do (uploadPicture).
  function pictureFromHere(kind, then) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/svg+xml,image/webp,image/gif';
    input.hidden = true;
    input.id = 'studioPictureFile';
    const old = $('#studioPictureFile');
    if (old) old.remove();
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      toast('Sending the picture…');
      uploadPicture(file, file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 80), kind).then(function (address) { if (address) then(address); });
    });
    input.click();
  }

  function renderAssetWorkspace(category, requestedPage, requestedQuery) {
    const selected = category || 'uploaded';
    const query = String(requestedQuery || '').trim();
    const words = query.toLowerCase();
    const view = $('#studioSectionView');
    const loaded = selected === 'uploaded' ? !!mediaLibrary : !!assetManifest;
    const found = assetsOf(selected).filter(function (item) {
      return !words || [item.name, item.file, item.iata, item.group, item.subcategory].some(function (value) { return String(value || '').toLowerCase().includes(words); });
    });
    const totalPages = Math.max(1, Math.ceil(found.length / ASSET_PAGE_SIZE));
    const currentPage = Math.min(Math.max(1, Number(requestedPage) || 1), totalPages);
    const firstIndex = (currentPage - 1) * ASSET_PAGE_SIZE;
    const items = found.slice(firstIndex, firstIndex + ASSET_PAGE_SIZE);
    const kind = ASSET_KINDS.find(function (item) { return item[0] === selected; });
    const count = function (id) { return id === 'uploaded' ? (mediaLibrary ? assetsOf(id).length : '…') : assetManifest ? assetsOf(id).length : '…'; };
    const total = assetManifest ? ASSET_KINDS.reduce(function (sum, item) { return sum + (item[0] === 'uploaded' ? 0 : assetsOf(item[0]).length); }, 0) : '…';
    const empty = !loaded ? 'Loading the pictures…' : query ? 'No picture has that word.' : 'Nothing uploaded yet.';
    view.innerHTML = sectionShell('Assets', 'Pictures to use on a screen. Click one to put it on “' + documentModel.name + '”.', '<button class="section-button primary" id="uploadAsset">＋ Upload a picture</button>') +
      '<div class="section-stats"><div class="section-stat"><small>Pictures of the site</small><strong>' + total + '</strong></div><div class="section-stat"><small>Uploaded</small><strong>' + count('uploaded') + '</strong></div><div class="section-stat"><small>Airline logos</small><strong>' + count('airline') + '</strong></div><div class="section-stat"><small>Weather</small><strong>' + count('weather') + '</strong></div></div>' +
      '<div class="assets-layout"><aside class="asset-categories">' + ASSET_KINDS.map(function (item) { return '<button data-asset-category="' + item[0] + '" class="' + (item[0] === selected ? 'is-active' : '') + '">' + item[1] + '<span>' + count(item[0]) + '</span></button>'; }).join('') + '</aside>' +
      '<section class="asset-panel"><h2>' + escapeHTML(kind[1]) + '</h2>' +
      '<form class="asset-toolbar" id="assetSearchForm"><label class="asset-search"><span>Search here</span><input id="assetSearch" type="search" value="' + escapeHTML(query) + '" placeholder="Name, airline code or group"></label><button class="section-button" type="submit">Search</button>' + (query ? '<button class="section-button" id="assetClear" type="button">Clear</button>' : '') +
      '<small>' + (found.length ? 'Showing ' + (firstIndex + 1) + '–' + (firstIndex + items.length) + ' of ' + found.length : '') + '</small></form>' +
      (items.length ? '<div class="asset-browser">' + items.map(function (item) {
        return '<button type="button" class="asset-item" data-asset-src="' + escapeHTML(item.path) + '" title="Put “' + escapeHTML(item.name) + '” on the screen"><img src="' + escapeHTML(item.path) + '" alt="" loading="lazy"><small>' + escapeHTML(item.name) + '</small></button>';
      }).join('') + '</div>' : '<div class="section-empty">' + empty + '</div>') +
      (totalPages > 1 ? '<nav class="asset-pagination" aria-label="Pages"><button class="section-button" id="assetPrevious" ' + (currentPage === 1 ? 'disabled' : '') + '>← Previous</button><span>Page ' + currentPage + ' of ' + totalPages + '</span><button class="section-button" id="assetNext" ' + (currentPage === totalPages ? 'disabled' : '') + '>Next →</button></nav>' : '') +
      '</section></div>';
    showSection();
    $('#sectionBack').addEventListener('click', closeSection);
    const placed = function (path) { closeSection(); addModuleOfType('image', { src: path }); };
    $('#uploadAsset').addEventListener('click', function () { pictureFromHere(UPLOAD_KINDS[selected] || 'background', function () { readAssets(function () { if (openedSection === 'assets') renderAssetWorkspace('uploaded', 1, ''); }); toast('Uploaded. Click it to put it on the screen.'); }); });
    $$('[data-asset-src]').forEach(function (button) { button.addEventListener('click', function () { placed(button.dataset.assetSrc); }); });
    $$('[data-asset-category]').forEach(function (button) { button.addEventListener('click', function () { renderAssetWorkspace(button.dataset.assetCategory, 1, ''); }); });
    $('#assetSearchForm').addEventListener('submit', function (event) { event.preventDefault(); renderAssetWorkspace(selected, 1, $('#assetSearch').value); });
    if ($('#assetClear')) $('#assetClear').addEventListener('click', function () { renderAssetWorkspace(selected, 1, ''); });
    if ($('#assetPrevious')) $('#assetPrevious').addEventListener('click', function () { renderAssetWorkspace(selected, currentPage - 1, query); });
    if ($('#assetNext')) $('#assetNext').addEventListener('click', function () { renderAssetWorkspace(selected, currentPage + 1, query); });
    readAssets(function () { if (openedSection === 'assets') renderAssetWorkspace(selected, currentPage, query); });
  }

  function showDialog(title, copy, rows, actions) {
    $('#studioDialogContent').innerHTML = '<h2 class="dialog-title">' + escapeHTML(title) + '</h2><p class="dialog-copy">' + copy + '</p><div class="dialog-list">' + rows.map(function (row) { return '<div><span>' + row[0] + '</span><strong>' + row[1] + '</strong></div>'; }).join('') + '</div>' + (actions || '');
    if (!$('#studioDialog').open) $('#studioDialog').showModal();
  }

  /* ── Saved for the airport (v24237) ────────────────────────────────── */
  // A design is kept on the server for its airport (workers/fids-proxy.js,
  // handleStudioSave and the rest), and what a TV plays is its published
  // version. This browser keeps a draft copy as it is edited, sent to the
  // server a moment later; a design that was only ever in this browser is
  // offered once to be saved for the airport, and stays listed as "Only in
  // this browser" with the same button until it is. An Admin, or a Manager of
  // the airport, saves and publishes; a User opens and looks. A picture is
  // kept by its address in the media library or the asset library, never
  // pasted into the design. A design goes on a TV with the words staff typed
  // in every language its screen shows (Render.languagesOf), or not at all.
  const API = 'https://fids-proxy.n-leblanc1984.workers.dev';
  const OFFERED_KEY = 'orion_studio_offered:v1';
  const SAVE_DELAY_MS = 1500;
  const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
  // the sign-in of the boards (js/auth.js declares it as a page-wide const)
  const Sign = (function () { try { return typeof Auth === 'object' && Auth ? Auth : null; } catch (error) { return null; } })();
  // (saving, v24283: how many saves are on their way. Two can be: the one that
  // was sent, and the one that leaves with the page. It was a yes or a no, so
  // the first answer said that nothing was being saved, and a design put back
  // as it was, asked away in between, was refused and stayed at the airport)
  // (boardDesigns, v24283: the design of each kind of board that is the board
  // of the airport on the website, by id, as the list of designs says)
  const cloud = { signedIn: false, who: '', role: '', canChange: false, loaded: false, failed: '', ended: false, docs: {}, boardDesigns: {}, saving: 0, error: '', refused: {}, screens: null, screensError: '' };
  const SAVE_AGAIN_MS = 20000;
  const createdHere = {};
  let cloudTimer = null;

  // ONE WRITE A SECOND (v24237). The server writes the index of an airport's
  // designs on every save, and its storage takes one write a second to the
  // same key: the Studio's own writes (save, publish, roll back, delete, a
  // TV's design) go one after another, WRITE_GAP_MS apart, so "Save all"
  // and an autosave beside a publish never meet inside the same second.
  const WRITE_GAP_MS = 1100;
  let writeChain = Promise.resolve();
  let lastWriteAt = 0;
  function api(method, path, body, raw) {
    if (method === 'GET') return apiNow(method, path, body, raw);
    const turn = writeChain.then(function () {
      const wait = Math.max(0, lastWriteAt + WRITE_GAP_MS - Date.now());
      return wait ? new Promise(function (go) { setTimeout(go, wait); }) : null;
    }).then(function () {
      return apiNow(method, path, body, raw);
    }).then(function (answer) { lastWriteAt = Date.now(); return answer; });
    writeChain = turn.catch(function () {});
    return turn;
  }

  function apiNow(method, path, body, raw) {
    const headers = {};
    const token = Sign && Sign.token;
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';
    if (raw) headers['Content-Type'] = raw;
    const options = { method: method, headers: headers, cache: 'no-store' };
    if (body !== undefined) options.body = raw ? body : JSON.stringify(body);
    return fetch(API + path, options).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) { return { status: response.status, data: data || {} }; });
    }, function () { return { status: 0, data: {} }; });
  }

  function cloudRefusal(answer, what) {
    if (answer.status === 0) return what + ': the server did not answer. This browser keeps the draft.';
    if (answer.status === 401) return what + ': sign in again.';
    return what + ': ' + (answer.data && answer.data.error || 'the server said no (' + answer.status + ')') + '.';
  }

  // v24278 — A DESIGN THE AIRPORT DID NOT KEEP, AND WHY. Said in words under
  // the bar while the design is open and on its card on the start page ("Not
  // saved" alone told nobody what to do). What another try can mend (a server
  // that did not answer) is tried again by itself.
  function notKept(model, why, next) {
    // it goes on after a colon: "Not saved for YQM: the name has markup in it."
    why = String(why || 'the server said no').replace(/\.+$/, '').replace(/^[A-Z](?=[a-z ])/, function (letter) { return letter.toLowerCase(); });
    cloud.refused[model.id] = { why: why, next: next || '' };
    cloud.error = 'Not saved for ' + model.airport.iata + ': ' + why + '.';
    if (next === 'again' && model.id === documentModel.id) {
      clearTimeout(cloudTimer);
      cloudTimer = setTimeout(function () { cloudTimer = null; cloudSave(documentModel); }, SAVE_AGAIN_MS);
    }
  }
  function refusedSave(model, answer) {
    if (answer.status === 0) notKept(model, 'the server did not answer', 'again');
    else if (answer.status === 401) notKept(model, 'your sign-in has ended', 'signin');
    else notKept(model, answer.data && answer.data.error || 'the server said no (' + answer.status + ')', answer.status === 429 || answer.status >= 500 ? 'again' : '');
  }
  function nowKept(model) {
    cloud.error = '';
    delete cloud.refused[model.id];
  }
  const KEPT_HERE = { again: 'Your work is kept on this computer, and is sent again by itself.', signin: 'Your work is kept on this computer. Sign in again to save it.' };
  function notKeptLine(refused, iata) {
    return 'Not saved for ' + iata + ': ' + refused.why + '. ' + (KEPT_HERE[refused.next] || 'Your work is kept on this computer.');
  }

  /** The words a passenger reads in a design, as a map of the nine languages. */
  function isWordProp(module, key) { return (Render.WORD_PROPS[module.type] || []).indexOf(key) !== -1; }
  function wordIn(value, lang) { return value && typeof value === 'object' ? String(value[lang] || '') : ''; }
  function wordsWith(value, lang, text) {
    const map = {};
    if (value && typeof value === 'object') NINE.forEach(function (code) { if (value[code]) map[code] = String(value[code]); });
    else if (typeof value === 'string' && value) map[documentModel.languages.primary || 'en'] = value;
    if (text) map[lang] = text; else delete map[lang];
    return Object.keys(map).length ? map : '';
  }
  // A design from before keeps its words in one language, as a string: the
  // Studio takes that string as the words of the design's main language.
  function wordsToMaps(doc) {
    const primary = doc.languages && doc.languages.primary || 'en';
    const fix = function (type, props) {
      (Render.WORD_PROPS[type] || []).forEach(function (key) {
        if (typeof props[key] === 'string' && props[key]) { const map = {}; map[primary] = props[key]; props[key] = map; }
      });
    };
    const types = {};
    (doc.modules || []).forEach(function (module) { types[module.id] = module.type; if (module.props) fix(module.type, module.props); });
    (doc.scenes || []).forEach(function (scene) {
      Object.keys(scene.overrides || {}).forEach(function (id) { const entry = scene.overrides[id]; if (entry && entry.props && types[id]) fix(types[id], entry.props); });
    });
    return doc;
  }
  /**
   * What a design still lacks before it can go on a TV (the server asks the
   * same, studioMissingWords): every state it can show, read as the canvas
   * draws it, so a module a state switches on is asked for its words too. A
   * word is listed once, under the state it is written in ('' for the design),
   * with the languages of its screen that it lacks (languagesLeft).
   */
  function missingWords(doc) {
    const out = [];
    const listed = {};
    const own = function (object, key) { return !!object && Object.prototype.hasOwnProperty.call(object, key); };
    const add = function (module, prop, scene, missing) {
      const key = module.id + '|' + prop + '|' + scene;
      if (listed[key]) return;
      listed[key] = 1;
      out.push({ module: module.id, type: module.type, prop: prop, scene: scene, missing: missing });
    };
    const states = [{ id: '', overrides: null }].concat((doc.scenes || []).map(function (scene) { return { id: scene.id, overrides: scene.overrides || null }; }));
    states.forEach(function (state) {
      (doc.modules || []).forEach(function (module) {
        const entry = state.overrides && own(state.overrides, module.id) ? state.overrides[module.id] : null;
        const shown = entry && typeof entry.enabled === 'boolean' ? entry.enabled : module.enabled !== false;
        if (!shown) return;
        const base = module.props || {};
        const over = entry && entry.props && typeof entry.props === 'object' ? entry.props : null;
        (Render.WORD_PROPS[module.type] || []).forEach(function (key) {
          const fromState = !!over && own(over, key);
          const value = fromState ? over[key] : base[key];
          if (value === undefined || value === '') return;
          const missing = languagesLeft(value, doc);
          if (missing.length) add(module, key, fromState ? state.id : '', missing);
        });
        if (module.type === 'image') {
          const fromState = !!over && own(over, 'src');
          if (!(fromState ? over.src : base.src)) add(module, 'src', fromState ? state.id : '', ['picture']);
        }
      });
    });
    return out;
  }
  /** Where a design has a picture pasted into it, or ''. */
  function pastedPicture(doc) {
    if (/^data:/i.test(doc.brand && doc.brand.logo || '')) return 'the logo';
    const block = (doc.modules || []).find(function (module) { return module.type === 'image' && /^data:/i.test(module.props && module.props.src || ''); });
    return block ? 'an image block' : '';
  }

  function wordField(module, key, label, multiline, placeholder, spaced) {
    const value = module.props[key];
    const lang = previewLanguage;
    const meta = Schema.LANGUAGES.find(function (item) { return item.code === lang; }) || Schema.LANGUAGES[0];
    const shown = escapeHTML(wordIn(value, lang));
    const attrs = ' data-prop="' + key + '" lang="' + escapeHTML(lang) + '" dir="' + meta.direction + '" placeholder="' + (placeholder || '') + '"';
    const input = multiline ? '<textarea' + attrs + '>' + shown + '</textarea>' : '<input' + attrs + ' value="' + shown + '">';
    const needed = Render.languagesOf(documentModel);
    const strip = '<div class="word-langs" role="group" aria-label="' + escapeHTML(label) + ' in each language">' + Schema.LANGUAGES.map(function (item) {
      const done = !!wordIn(value, item.code);
      return '<button type="button" class="word-lang' + (done ? ' is-done' : '') + (item.code === lang ? ' is-active' : '') + '" data-word-lang="' + item.code + '" title="' + escapeHTML(item.label) + (done ? '' : needed.indexOf(item.code) === -1 ? ' · not needed here' : ' · missing') + '">' + item.code.toUpperCase() + '</button>';
    }).join('') + '</div>';
    return '<div class="field"' + (spaced ? ' style="margin-top:9px"' : '') + '><label>' + escapeHTML(label) + ' · ' + escapeHTML(meta.label) + '</label>' + input + strip + '</div>';
  }

  function moduleName(id) {
    const module = documentModel.modules.find(function (item) { return item.id === id; });
    return module ? moduleDefinition(module).label : id;
  }

  /** The Lang tab: what is still missing before a TV can play the design. */
  function wordsReadiness() {
    const missing = missingWords(documentModel), names = languageNames(Render.languagesOf(documentModel));
    if (!missing.length) return '<section class="inspector-section"><h3>The words of this screen</h3><p class="words-ready">● Every word is there in ' + names + '.</p></section>';
    return '<section class="inspector-section"><h3>Words still missing</h3><p style="color:var(--muted);font-size:10px;line-height:1.5;margin:0 0 8px">Every word needs ' + names + '. Click one to fill it in.</p><div class="words-missing">' +
      missing.map(function (item) {
        const scene = item.scene ? ' (' + escapeHTML((documentModel.scenes.find(function (entry) { return entry.id === item.scene; }) || { label: item.scene }).label) + ')' : '';
        const what = item.prop === 'src' ? 'no picture chosen' : escapeHTML(item.prop) + ': ' + item.missing.map(function (code) { return code.toUpperCase(); }).join(' ');
        return '<button type="button" data-fix-word="' + escapeHTML(item.module) + '|' + (item.prop === 'src' ? '' : item.missing[0]) + '|' + escapeHTML(item.scene) + '"><b>' + escapeHTML(moduleName(item.module)) + scene + '</b><span>' + what + '</span></button>';
      }).join('') + '</div></section>';
  }

  /** A picture to the media library (an Admin): its address, or '' with the reason said. */
  function uploadPicture(file, label, kind) {
    if (!cloud.signedIn) { toast('Sign in first. Then you can add your own pictures.'); return Promise.resolve(''); }
    if (cloud.role !== 'admin') {
      toast('Only an Admin can add a picture. Ask an Admin, then pick it here.');
      return Promise.resolve('');
    }
    const type = file.type || 'image/png';
    if (!/^image\/(png|jpeg|svg\+xml|webp|gif)$/.test(type)) { toast('A picture is a PNG, JPEG, SVG, WebP or GIF file.'); return Promise.resolve(''); }
    return api('POST', '/api/media-library/upload?category=' + encodeURIComponent(kind || 'airport-logo') + '&label=' + encodeURIComponent(label), file, type).then(function (answer) {
      if (answer.status !== 200 || !answer.data.item || !answer.data.item.url) { toast(cloudRefusal(answer, 'Not uploaded')); return ''; }
      mediaLibrary = null;
      return answer.data.item.url;
    });
  }

  // A design made before, with its logo pasted in: an Admin moves it to the
  // media library on the next save; anyone else is told what to do.
  function movePastedLogo(doc) {
    if (!/^data:/i.test(doc.brand && doc.brand.logo || '')) return Promise.resolve(true);
    if (cloud.role !== 'admin') {
      cloud.error = 'The logo of this design cannot be saved. Pick another logo, or remove it.';
      return Promise.resolve(false);
    }
    const match = /^data:([^;,]+)(;base64)?,(.*)$/i.exec(doc.brand.logo);
    if (!match) { cloud.error = 'The logo cannot be read. Pick another one.'; return Promise.resolve(false); }
    let bytes;
    try {
      const text = match[2] ? atob(match[3]) : decodeURIComponent(match[3]);
      bytes = new Uint8Array(text.length);
      for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index);
    } catch (error) { cloud.error = 'The logo cannot be read. Pick another one.'; return Promise.resolve(false); }
    const file = new Blob([bytes], { type: match[1] });
    return uploadPicture(file, doc.airport.iata + ' logo').then(function (address) {
      if (!address) { cloud.error = 'The logo could not be added. Pick another one.'; return false; }
      doc.brand.logo = address;
      if (doc === documentModel) { persistDraft(); renderCanvas(); }
      toast('The logo is with your pictures now.');
      return true;
    });
  }

  // A design ready for the server: a pasted logo moved to the media library
  // first, and no picture pasted anywhere else.
  function readyForCloud(model) {
    return movePastedLogo(model).then(function (moved) {
      const why = !moved ? cloud.error : pastedPicture(model) ? 'One picture cannot be saved. Pick it again.' : '';
      if (!why) return true;
      notKept(model, why);
      updateSaveState(); renderCloudChip();
      return false;
    });
  }

  function cloudSave(doc) {
    const model = doc || documentModel;
    const iata = model.airport.iata;
    if (!cloud.canChange) return Promise.resolve(false);
    return readyForCloud(model).then(function (ready) {
      if (!ready) return false;
      cloud.saving += 1; renderCloudChip();
      return api('PUT', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(model.id), { document: model }).then(function (answer) {
        cloud.saving -= 1;
        if (answer.status !== 200) {
          refusedSave(model, answer);
          updateSaveState(); renderCloudChip();
          return false;
        }
        nowKept(model);
        cloud.docs[model.id] = { id: model.id, name: model.name, family: model.family, base: model.base, updatedAt: Number(answer.data.updatedAt) || Date.now(), published: answer.data.published || null };
        keepCopy('designs', model.id, cloud.docs[model.id].updatedAt, answer.data.document);
        markSynced(model, answer.data.updatedAt);
        adoptZone(model, answer.data.document);
        delete createdHere[model.id];
        updateSaveState(); renderCloudChip();
        if (view === 'start') dropUnchanged();
        return true;
      });
    });
  }

  // The server keeps each design in the time zone of its airport (the
  // boards' own table): the clock of this preview follows it from the first save.
  function adoptZone(model, kept) {
    const tz = kept && kept.airport && typeof kept.airport.timezone === 'string' ? kept.airport.timezone : '';
    if (tz && model.airport.timezone !== tz) {
      model.airport.timezone = tz;
      if (model === documentModel) renderCanvas();
    }
  }

  function scheduleCloudSave() {
    if (!cloud.canChange) return;
    if (!cloud.docs[documentModel.id] && !createdHere[documentModel.id] && !cloud.refused[documentModel.id]) return;
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(function () { cloudTimer = null; cloudSave(documentModel); }, SAVE_DELAY_MS);
  }

  // v24278 — a change still waiting its moment is sent now, before another
  // design takes its place or the page is left: the timer saves the design
  // open when it fires, so the last change to the one before it was not sent.
  function sendWaitingSave() {
    if (!cloudTimer) return Promise.resolve(true);
    clearTimeout(cloudTimer);
    cloudTimer = null;
    return cloudSave(documentModel);
  }

  /** A design by its id: the server copy when it is saved there, else this browser. */
  function fetchDocument(id) {
    const local = loadDocuments().find(function (item) { return item.id === id; });
    if (!cloud.docs[id]) return Promise.resolve(local ? wordsToMaps(Schema.normalizeDocument(local)) : null);
    return api('GET', '/api/studio/designs/' + encodeURIComponent(documentModel.airport.iata) + '/' + encodeURIComponent(id)).then(function (answer) {
      if (answer.status === 200 && answer.data.document) return wordsToMaps(Schema.normalizeDocument(answer.data.document));
      if (local) { toast(cloudRefusal(answer, 'The airport copy could not be read') + ' Opened the copy in this browser.'); return wordsToMaps(Schema.normalizeDocument(local)); }
      toast(cloudRefusal(answer, 'Not opened'));
      return null;
    });
  }

  function refreshCloud() {
    cloud.signedIn = !!(Sign && Sign.token);
    if (!cloud.signedIn) {
      cloud.loaded = true; cloud.canChange = false; cloud.docs = {}; cloud.boardDesigns = {}; cloud.refused = {}; cloud.who = ''; cloud.role = ''; cloud.screens = null;
      updateSaveState(); renderCloudChip();
      return Promise.resolve();
    }
    const iata = documentModel.airport.iata;
    return Promise.all([api('GET', '/api/me'), api('GET', '/api/studio/designs/' + encodeURIComponent(iata))]).then(function (answers) {
      const me = answers[0], list = answers[1];
      if (me.status === 401 || list.status === 401) {
        if (Sign) Sign.logout();
        cloud.signedIn = false; cloud.canChange = false; cloud.docs = {}; cloud.refused = {}; cloud.ended = true;
        toast('The sign-in has ended. Sign in again to save for the airport.');
      } else if (list.status !== 200) {
        cloud.failed = cloudRefusal(list, 'The designs of ' + iata + ' could not be read');
      } else {
        cloud.failed = ''; cloud.ended = false;
        cloud.who = me.data.displayName || me.data.username || '';
        cloud.role = me.data.role || '';
        cloud.docs = list.data.docs || {};
        cloud.boardDesigns = siteKept(list.data.boardDesigns);
        cloud.canChange = !!list.data.canChange;
        // the TVs of the airport, for what plays where (Publish, Displays)
        if (cloud.canChange) loadScreensList().then(function () { if (view === 'start') renderStart(); });
      }
      cloud.loaded = true;
      updateSaveState(); renderCloudChip();
      if (view === 'start') { dropUnchanged(); renderStart(); }
      // the full view offers the designs only in this browser, one by one; the
      // rest of the page keeps them for the airport without a question, while
      // whoever signed in goes on
      if (cloud.signedIn && !cloud.failed) return settleOpenDocument().then(function () { if (view === 'full') return offerLocalOnce(); saveLocalQuietly(); });
    });
  }

  // Which airport copy of each design this browser last sent or took, by
  // the server's own time (updatedAt of the airport's list), never by this
  // computer's clock, which may run fast.
  const SYNCED_KEY = 'orion_studio_synced:v1';
  function syncedTimes(airport) {
    try { const all = JSON.parse(localStorage.getItem(Schema.airportStorageKey(SYNCED_KEY, airport)) || '{}'); return all && typeof all === 'object' ? all : {}; }
    catch (error) { return {}; }
  }
  function markSynced(model, at) {
    const time = Number(at);
    if (!model || !model.id || !Number.isFinite(time) || time <= 0) return;
    const all = syncedTimes(model.airport);
    all[model.id] = time;
    try { localStorage.setItem(Schema.airportStorageKey(SYNCED_KEY, model.airport), JSON.stringify(all)); } catch (error) {}
    noteChange(model.id, false);
  }

  // v24278 — the designs changed in this browser since the airport copy of
  // them was last sent or taken (markSynced)
  const CHANGED_KEY = 'orion_studio_changed:v1';
  function changedHere() {
    try { const all = JSON.parse(localStorage.getItem(Schema.airportStorageKey(CHANGED_KEY, documentModel.airport)) || '{}'); return all && typeof all === 'object' ? all : {}; }
    catch (error) { return {}; }
  }
  function noteChange(id, changed) {
    const all = changedHere();
    if (!!all[id] === changed) return;
    if (changed) all[id] = 1; else delete all[id];
    try { localStorage.setItem(Schema.airportStorageKey(CHANGED_KEY, documentModel.airport), JSON.stringify(all)); } catch (error) {}
  }

  // v24278 — A CHANGE OF SOMEBODY WHO MAY ONLY LOOK (a User, or a Manager of
  // another airport) was called Saved, and the next load put the copy of the
  // airport in its place. Their first change now makes the design a copy of
  // their own, on this computer; the one of the airport stays as it was.
  function lookOnly() { return cloud.signedIn && !cloud.canChange && !!cloud.docs[documentModel.id]; }
  function ownCopy() {
    const was = documentModel.id;
    const saved = cloud.docs[was];
    const theirs = saved.name || 'No name';
    const copyName = freshName(theirs.slice(0, 70) + ' copy', yourDesigns().map(function (entry) { return entry.name; }));
    const id = newId();
    const own = function (entry) { entry.id = id; if (!entry.name || entry.name === theirs) entry.name = copyName; return entry; };
    const step = function (snapshot) { return JSON.stringify(own(JSON.parse(snapshot))); };
    own(documentModel);
    historyUndo = historyUndo.map(step);
    historyRedo = historyRedo.map(step);
    historySnapshot = documentSnapshot();
    // the list shows the one of the airport again, as the airport keeps it
    writeDocuments(loadDocuments().filter(function (entry) { return entry && entry.id !== was; }));
    noteChange(was, false);
    $('#studioName').value = $('#easyName').value = documentModel.name;
    if (view !== 'start') nameAddress(id);
    toast('You can look at “' + theirs + '”, not change it. Your changes are in “' + documentModel.name + '”, on this computer.');
  }
  function newId() { return 'doc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); }

  // The design open in this browser, against the airport copy: a User looks
  // at the airport copy; when the airport copy is still the one this browser
  // last sent or took, the draft here is the newer, and is sent; when it
  // changed since (saved from another computer), it replaces the draft. A
  // draft this browser never sent nor took is weighed by its time, as before.
  // What a User changed here before the sign-in was read is kept as a copy.
  function settleOpenDocument() {
    const saved = cloud.docs[documentModel.id];
    if (!saved) return Promise.resolve();
    const synced = syncedTimes(documentModel.airport)[documentModel.id];
    const localTime = Date.parse(documentModel.updatedAt || '') || 0;
    const oursIsNewer = synced ? synced === saved.updatedAt : localTime >= (saved.updatedAt || 0);
    if (cloud.canChange && oursIsNewer) { scheduleCloudSave(); return Promise.resolve(); }
    const id = documentModel.id;
    return api('GET', '/api/studio/designs/' + encodeURIComponent(documentModel.airport.iata) + '/' + encodeURIComponent(id)).then(function (answer) {
      if (answer.status !== 200 || !answer.data.document || id !== documentModel.id) return;
      const fresh = wordsToMaps(Schema.normalizeDocument(answer.data.document));
      const differs = JSON.stringify(Object.assign({}, fresh, { updatedAt: '' })) !== JSON.stringify(Object.assign({}, documentModel, { updatedAt: '' }));
      if (differs && !cloud.canChange && changedHere()[id]) {
        ownCopy(); persistDraft(); updateSaveState();
        if (view === 'start') renderStart();
        return;
      }
      if (differs) adoptDocument(fresh, cloud.canChange ? 'Opened the newer copy saved for ' + documentModel.airport.iata + '.' : 'Opened the copy saved for ' + documentModel.airport.iata + ' (look only).');
      markSynced(documentModel, answer.data.updatedAt || saved.updatedAt);
    });
  }

  // Once per design: a design only in this browser is offered to the airport.
  function offerLocalOnce() {
    if (!cloud.canChange) return;
    const iata = documentModel.airport.iata;
    const key = Schema.airportStorageKey(OFFERED_KEY, documentModel.airport);
    let offered = [];
    try { offered = JSON.parse(localStorage.getItem(key) || '[]'); if (!Array.isArray(offered)) offered = []; } catch (error) { offered = []; }
    const waiting = loadDocuments().filter(function (entry) { return entry && entry.id && !cloud.docs[entry.id] && !createdHere[entry.id] && offered.indexOf(entry.id) === -1; });
    if (!waiting.length) return;
    try { localStorage.setItem(key, JSON.stringify(offered.concat(waiting.map(function (entry) { return entry.id; })))); } catch (error) {}
    $('#studioDialogContent').innerHTML = '<h2 class="dialog-title">Designs only in this browser</h2><p class="dialog-copy">' + waiting.length + (waiting.length === 1 ? ' design was' : ' designs were') +
      ' made here before the Studio kept designs for the airport. Save ' + (waiting.length === 1 ? 'it' : 'them') + ' to ' + escapeHTML(iata) + ' to publish to a TV and to open ' + (waiting.length === 1 ? 'it' : 'them') + ' from another computer. Nothing is deleted: ' +
      (waiting.length === 1 ? 'it stays' : 'they stay') + ' in this browser, and in Templates, marked “Only in this browser”, until saved.</p><div class="dialog-list">' +
      waiting.map(function (entry) {
        return '<div><span>' + escapeHTML(entry.name || 'Untitled display') + '<small style="display:block;color:#667085">' + escapeHTML((Schema.DISPLAY_FAMILIES[entry.family] || { label: entry.family }).label) + '</small></span><strong><button class="button button-primary" type="button" data-offer-save="' + escapeHTML(entry.id) + '">Save to the airport</button></strong></div>';
      }).join('') + '</div><div class="dialog-actions"><button class="button button-secondary" value="close">Not now</button>' +
      (waiting.length > 1 ? '<button class="button button-primary" type="button" id="studioOfferAll">Save all ' + waiting.length + ' to the airport</button>' : '') + '</div>';
    if (!$('#studioDialog').open) $('#studioDialog').showModal();
    const saveOne = function (button) {
      const entry = waiting.find(function (item) { return item.id === button.dataset.offerSave; });
      if (!entry || button.disabled) return Promise.resolve();
      button.disabled = true; button.textContent = 'Saving…';
      return cloudSave(wordsToMaps(Schema.normalizeDocument(entry))).then(function (ok) {
        button.textContent = ok ? 'Saved for ' + iata : 'Not saved';
        if (!ok) { button.disabled = false; toast(cloud.error || 'Not saved.'); }
      });
    };
    $$('[data-offer-save]').forEach(function (button) { button.addEventListener('click', function () { saveOne(button); }); });
    if ($('#studioOfferAll')) $('#studioOfferAll').addEventListener('click', function () {
      $$('[data-offer-save]').reduce(function (chain, button) { return chain.then(function () { return saveOne(button); }); }, Promise.resolve());
    });
  }

  function signInDialog() {
    const iata = documentModel.airport.iata;
    signInWindow('Sign in', 'Use the name and password of the boards and the settings page.', function () {
      easyClose();
      toast(cloud.failed ? cloud.failed : cloud.canChange ? 'Signed in. Your designs are kept for ' + iata + '.' : 'Signed in. You can open and look at the designs of ' + iata + '.');
      if (openedSection) openSection(openedSection);
      if ($('#studioDialog').open && $('#studioApprove')) publishReview();
    });
  }

  function renderCloudChip() {
    renderAccount();
    const node = $('#studioCloud');
    if (!node) return;
    if (!cloud.signedIn) { node.textContent = 'Sign in'; node.title = 'Sign in to save designs for the airport'; return; }
    node.textContent = (cloud.who || 'Signed in') + (cloud.canChange ? '' : ' · look only');
    node.title = 'Signed in' + (cloud.role ? ' as ' + cloud.role : '') + '. Click to sign out.';
  }

  // The line at the top of the Templates and Displays sections.
  function cloudNotice() {
    const iata = documentModel.airport.iata;
    if (!cloud.signedIn) return '<div class="section-note cloud-note"><span>Designs are kept for ' + escapeHTML(iata) + ' once you sign in. Until then they stay in this browser only.</span><button class="section-button primary" type="button" data-cloud-signin>Sign in</button></div>';
    if (cloud.failed) return '<div class="section-note cloud-note is-bad"><span>' + escapeHTML(cloud.failed) + '</span><button class="section-button" type="button" data-cloud-retry>Try again</button></div>';
    if (!cloud.canChange) return '<div class="section-note cloud-note"><span>You can open and look at the designs of ' + escapeHTML(iata) + '. Only an Admin, or a Manager of ' + escapeHTML(iata) + ', saves and publishes them.</span></div>';
    return '';
  }
  function bindCloudNotice(again) {
    $$('[data-cloud-signin]').forEach(function (button) { button.addEventListener('click', signInDialog); });
    $$('[data-cloud-retry]').forEach(function (button) { button.addEventListener('click', function () { refreshCloud().then(again); }); });
  }

  function publishReview() {
    saveDraft();
    const iata = documentModel.airport.iata;
    const validation = Schema.validateDocument(documentModel);
    const missing = missingWords(documentModel);
    const pasted = pastedPicture(documentModel);
    const saved = cloud.docs[documentModel.id];
    const live = saved && saved.published;
    const nextVersion = (live && live.version || 0) + 1;
    const playing = (cloud.screens || []).filter(function (screen) { return screen.airport === iata && screen.design === documentModel.id; });
    const reason = !cloud.signedIn ? 'Sign in as an Admin, or a Manager of ' + iata + ', to publish.'
      : !cloud.canChange ? 'Only an Admin, or a Manager of ' + iata + ', can publish. You can look.'
      : !validation.valid ? validation.errors[0]
      : missing.length ? 'Not yet: every word needs ' + languageNames(Render.languagesOf(documentModel)) + ', and every image block a picture. What is missing is listed below.'
      : pasted ? 'Not yet: ' + pasted + ' cannot go on a TV. Pick the picture again.'
      : '';
    const missingList = missing.length ? '<div class="words-missing in-dialog">' + missing.map(function (item) {
      return '<div><b>' + escapeHTML(moduleName(item.module)) + '</b><span>' + (item.prop === 'src' ? 'no picture chosen' : escapeHTML(item.prop) + ' · missing ' + item.missing.map(function (code) { return code.toUpperCase(); }).join(' ')) + '</span></div>';
    }).join('') + '</div>' : '';
    showDialog('Publish to the screens of ' + iata, (reason ? '<b class="publish-refused">' + escapeHTML(reason) + '</b> ' : '') +
      'Publishing makes this design the version that plays on every TV of ' + escapeHTML(iata) + ' whose line in the Screens list names it. A TV that cannot play it shows its normal board.', [
      ['Saved for the airport', saved ? 'Yes' : 'Not yet (publishing saves it)'],
      ['Published now', live ? 'v' + live.version + ' · ' + escapeHTML(new Date(live.publishedAt).toLocaleString()) : 'Not yet'],
      ['Schema & module contracts', validation.valid ? 'Passed' : escapeHTML(validation.errors[0])],
      ['States & rules', documentModel.scenes.length + ' states · TVs follow the rules'],
      ['Languages', languageNames(Render.languagesOf(documentModel))],
      ['Words in these languages', missing.length ? missing.length + ' to fill in' : 'All there'],
      ['Plays on', playing.length ? playing.map(function (screen) { return escapeHTML(screen.name); }).join(', ') : 'No TV yet: pick it as the Design of a TV in Displays']
    ], missingList + '<div id="studioVersions" class="studio-versions"></div><div class="dialog-actions"><button class="button button-secondary" value="close">Keep editing</button>' +
      (!cloud.signedIn ? '<button class="button button-primary" type="button" id="studioPublishSignIn">Sign in</button>' : '') +
      '<button class="button button-primary" type="button" id="studioApprove"' + (reason ? ' disabled title="' + escapeHTML(reason) + '"' : '') + '>Publish v' + nextVersion + '</button></div>');
    if ($('#studioPublishSignIn')) $('#studioPublishSignIn').addEventListener('click', signInDialog);
    $('#studioApprove').addEventListener('click', function () {
      const button = $('#studioApprove');
      button.disabled = true; button.textContent = 'Publishing…';
      cloudPublish().then(function (ok) {
        if (ok) { $('#studioDialog').close(); return; }
        button.disabled = false; button.textContent = 'Publish v' + nextVersion;
      });
    });
    if (saved) showVersions();
  }

  // The last published versions, each one a step back away.
  function showVersions() {
    const iata = documentModel.airport.iata;
    const id = documentModel.id;
    api('GET', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(id)).then(function (answer) {
      const box = $('#studioVersions');
      if (!box || id !== documentModel.id) return;
      if (answer.status !== 200) { box.innerHTML = '<p class="dialog-copy">' + escapeHTML(cloudRefusal(answer, 'The published versions could not be read')) + '</p>'; return; }
      const versions = Array.isArray(answer.data.versions) ? answer.data.versions : [];
      if (!versions.length) return;
      const now = answer.data.published && answer.data.published.version;
      box.innerHTML = '<h3>Published versions</h3>' + versions.map(function (version) {
        const current = version.version === now;
        return '<div class="version-row"><span>v' + version.version + ' · ' + escapeHTML(new Date(version.publishedAt).toLocaleString()) + (current ? ' · on the TVs now' : '') + '</span>' +
          (!current && cloud.canChange ? '<button class="button button-secondary" type="button" data-rollback="' + version.version + '">Roll back to v' + version.version + '</button>' : '') + '</div>';
      }).join('');
      $$('[data-rollback]').forEach(function (button) {
        button.addEventListener('click', function () {
          button.disabled = true;
          rollBack(Number(button.dataset.rollback));
        });
      });
    });
  }

  function rollBack(version) {
    const iata = documentModel.airport.iata;
    const id = documentModel.id;
    return api('POST', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(id) + '/rollback', { version: version }).then(function (answer) {
      if (answer.status !== 200) { toast(cloudRefusal(answer, 'Not rolled back')); return false; }
      cloud.docs[id] = Object.assign({}, cloud.docs[id], { published: { version: answer.data.version, publishedAt: Date.now() }, updatedAt: Number(answer.data.updatedAt) || Date.now() });
      if (answer.data.document) {
        const back = wordsToMaps(Schema.normalizeDocument(answer.data.document));
        back.updatedAt = new Date().toISOString();
        adoptDocument(back);
        markSynced(back, answer.data.updatedAt);
      }
      publishLocalCopy(answer.data.version);
      $('#studioDialog').close();
      toast('v' + version + ' is back on the TVs, as v' + answer.data.version + '.');
      return true;
    });
  }

  // Saved and published in one request: the server writes each of its keys
  // once (a save and then a publish wrote the airport's index twice inside a
  // second, and the second write was refused).
  function cloudPublish() {
    const model = documentModel;
    const iata = model.airport.iata;
    const id = model.id;
    clearTimeout(cloudTimer);
    cloudTimer = null;
    cloud.lacks = null;
    if (!cloud.canChange) return Promise.resolve(false);
    return readyForCloud(model).then(function (ready) {
      if (!ready) { toast(cloud.error || 'Not saved for ' + iata + '.'); return false; }
      cloud.saving += 1; renderCloudChip();
      return api('POST', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(id) + '/publish', { document: model }).then(function (answer) {
        cloud.saving -= 1;
        const taken = answer.status === 200 || answer.status === 422;
        if (taken) {
          // the working copy is saved for the airport either way
          nowKept(model);
          cloud.docs[id] = Object.assign({}, cloud.docs[id], { id: id, name: model.name, family: model.family, base: model.base, updatedAt: Number(answer.data.updatedAt) || Date.now() });
          markSynced(model, answer.data.updatedAt);
          adoptZone(model, answer.data.document);
          delete createdHere[id];
          keepCopy('designs', id, cloud.docs[id].updatedAt, answer.data.document);
        }
        if (answer.status === 422 && Array.isArray(answer.data.missing)) {
          cloud.lacks = answer.data.missing;
          updateSaveState(); renderCloudChip();
          toast('Not published: ' + answer.data.missing.length + ' word' + (answer.data.missing.length === 1 ? '' : 's') + ' still to fill in. See the Lang tab.');
          return false;
        }
        if (!taken) {
          refusedSave(model, answer);
          cloud.error = cloudRefusal(answer, 'Not published');
          updateSaveState(); renderCloudChip();
          toast(cloud.error);
          return false;
        }
        cloud.docs[id].published = { version: answer.data.version, publishedAt: answer.data.publishedAt };
        keepCopy('live', id, answer.data.version, answer.data.document);
        publishLocalCopy(answer.data.version);
        updateSaveState(); renderCloudChip();
        toast('“' + model.name + '” v' + answer.data.version + ' is published for ' + iata + '. Its TVs change within about a minute.');
        return true;
      });
    });
  }

  /* ── Publishing ────────────────────────────────────────────────────── */

  const PUBLISHED_KEY = 'orion_studio_published:v1';

  function publishedStorageKey() {
    return Schema.airportStorageKey(PUBLISHED_KEY, documentModel.airport);
  }

  function readPublished() {
    try { return JSON.parse(localStorage.getItem(publishedStorageKey()) || '{}') || {}; }
    catch (error) { return {}; }
  }

  function updateSaveState(suffix) {
    const iata = documentModel.airport.iata;
    const saved = cloud.docs[documentModel.id];
    let label;
    if (!cloud.signedIn) label = 'Only in this browser · sign in to save for ' + iata;
    else if (!saved) label = cloud.canChange ? (createdHere[documentModel.id] ? 'Saving for ' + iata + '…' : 'Only in this browser · Templates to save it') : 'Only in this browser';
    else label = 'Saved for ' + iata + (saved.published ? ' · v' + saved.published.version + ' published' : ' · not published') + (cloud.canChange ? '' : ' · look only');
    if (cloud.saving) label = 'Saving for ' + iata + '…';
    const refused = cloud.refused[documentModel.id];
    const problem = refused ? notKeptLine(refused, iata) : '';
    if (refused) label = 'Not saved for ' + iata + ': ' + refused.why;
    const node = $('#studioSaveState');
    node.textContent = label + (suffix ? ' · ' + suffix : '');
    node.title = problem;
    const look = !refused && !!saved && !cloud.canChange;
    const easy = $('#easySaved');
    easy.textContent = untouched() ? 'Nothing changed yet' : refused ? 'Not saved' : cloud.saving ? 'Saving…' : look ? 'Look only' : saved ? 'Saved' : 'Saved on this computer';
    easy.title = look ? 'What you change goes in a copy of your own, on this computer.' : '';
    easy.classList.toggle('is-bad', !!refused);
    easy.classList.toggle('is-look', look);
    // the reason and what to do, in words, under the bar
    $('#easyProblem').hidden = !refused;
    if ($('#easyProblemText').textContent !== problem) $('#easyProblemText').textContent = problem;
    $('#easyProblemGo').hidden = !refused || !refused.next;
    $('#easyProblemGo').textContent = refused && refused.next === 'signin' ? 'Sign in' : 'Try now';
    const behind = refused ? [] : tvsBehind(documentModel.id);
    // v24283 — the board of the airport on the website first: the update
    // reaches the TVs that show the design too
    const site = !refused && siteBehind(documentModel.id);
    $('#easyBehind').hidden = !behind.length && !site;
    if (site) { node.textContent += ' · ' + SITE_OLDER; $('#easyBehindText').textContent = SITE_OLDER; $('#easyBehindGo').textContent = SITE_UPDATE; }
    else if (behind.length) { node.textContent += ' · ' + behindLine(behind); $('#easyBehindText').textContent = behindLine(behind); $('#easyBehindGo').textContent = sendWords(behind); }
  }

  // A copy of the published version in this browser, so the player opened
  // from here with ?doc= shows it too (the TVs read the server's).
  function publishLocalCopy(version) {
    const store = readPublished();
    store[documentModel.id] = { version: version, publishedAt: new Date().toISOString(), document: JSON.parse(JSON.stringify(documentModel)) };
    try { localStorage.setItem(publishedStorageKey(), JSON.stringify(store)); } catch (error) {}
  }

  /* ── Displays & Live workspaces ────────────────────────────────────── */
  // v24237 — the real screens of the airport (the Screens list of the
  // settings page, GET /api/screens), each with its Design: the normal
  // board, or a published design of the airport made for that kind of
  // screen. The same choice is on the settings page.

  const BOARD_WORDS = { fids: 'Departures and arrivals', gids: 'Gate', bids: 'Baggage', checkin: 'Check-in' };
  // what a TV shows without a design; Check-in has no board of its own
  const SHOWS = { fids: 'the flight list', gids: 'its gate', bids: 'the baggage list', checkin: 'the flight list' };

  // a TV as the server keeps it. v24278 — `before`: the line it had, while a
  // design of another kind plays on it (screenLineBefore in fids-proxy.js)
  function tvLine(code, raw) {
    const part = function (line) { return { board: String(line.board || ''), gate: String(line.gate || ''), belt: String(line.belt || ''), choices: line.choices && typeof line.choices === 'object' && !Array.isArray(line.choices) ? line.choices : null }; };
    return Object.assign({ code: code, name: String(raw.name || code), airport: String(raw.airport || ''), design: String(raw.design || ''), designBase: String(raw.designBase || ''),
      before: raw.before && BOARD_WORDS[raw.before.board] ? part(raw.before) : null }, part(raw));
  }
  // the TV without its design, as the server is asked for it: the board and
  // the gate it had before, else the ones it has. Its belt and its choices
  // are left out: the server puts them back with the board (handlePutScreen)
  function normalLine(screen) {
    const line = screen.before || screen;
    return { name: screen.name, airport: screen.airport, board: line.board, gate: line.board === 'gids' ? line.gate : '', design: null };
  }
  function normalWords(screen) { return SHOWS[(screen.before || screen).board] || 'its normal board'; }
  // takes the design off; the problem in one sentence, or ''
  function putNormalBack(screen, name) {
    const body = Object.assign(normalLine(screen), name ? { name: name } : {});
    return api('PUT', '/api/screens/' + encodeURIComponent(screen.code), body).then(function (answer) {
      if (answer.status !== 200) return plainRefusal(answer, screen.name + ' was not changed');
      Object.assign(screen, tvLine(screen.code, Object.assign({}, body, answer.data.screen)));
      return '';
    });
  }

  function loadScreensList() {
    return api('GET', '/api/screens').then(function (answer) {
      if (answer.status !== 200) {
        cloud.screens = null;
        cloud.screensError = answer.status === 403 ? 'Only an Admin, or a Manager of ' + documentModel.airport.iata + ', can see its screens.' : cloudRefusal(answer, 'The screens could not be read');
        return null;
      }
      const all = answer.data.screens || {};
      cloud.screensError = '';
      cloud.screens = Object.keys(all).map(function (code) {
        return tvLine(code, all[code] || {});
      }).sort(function (a, b) { return a.name.localeCompare(b.name, 'en', { numeric: true }); });
      return cloud.screens;
    });
  }

  function designOptions(screen) {
    const board = screen.board, current = screen.design;
    const options = [['', screen.before || board === 'checkin' ? 'Board of the airport (' + normalWords(screen) + ')' : 'Board of the airport']];
    Object.keys(cloud.docs).forEach(function (id) {
      const entry = cloud.docs[id];
      if (entry.family === board && entry.published) options.push([id, entry.name + ' (v' + entry.published.version + ')']);
    });
    if (current && !options.some(function (option) { return option[0] === current; })) options.push([current, 'A design not published any more']);
    return options;
  }

  function renderDisplaysWorkspace() {
    const iata = documentModel.airport.iata;
    const view = $('#studioSectionView');
    const draw = function (note) {
      const screens = (cloud.screens || []).filter(function (screen) { return screen.airport === iata; });
      const playing = screens.filter(function (screen) { return screen.design; }).length;
      const rows = screens.map(function (screen) {
        const where = screen.board === 'gids' ? (screen.gate ? 'Gate ' + screen.gate : 'A gate the TV picks') : screen.board === 'bids' && screen.belt ? 'Carousel ' + screen.belt : (BOARD_WORDS[screen.board] || screen.board);
        const options = designOptions(screen);
        const chosen = cloud.docs[screen.design];
        const select = '<select data-screen-design="' + escapeHTML(screen.code) + '" aria-label="Design of ' + escapeHTML(screen.name) + '"' + (cloud.canChange ? '' : ' disabled') + '>' +
          options.map(function (option) { return '<option value="' + escapeHTML(option[0]) + '"' + (option[0] === screen.design ? ' selected' : '') + '>' + escapeHTML(option[1]) + '</option>'; }).join('') + '</select>';
        return '<div class="display-row"><div><h3>' + escapeHTML(screen.name) + '</h3><small>Code ' + escapeHTML(screen.code) + ' · ' + escapeHTML(where) + '</small></div>' +
          '<span class="display-meta">' + (screen.design ? 'Plays ' + escapeHTML(chosen ? chosen.name : screen.design) : screen.board === 'checkin' ? 'The flight list' : 'Its normal board') + '</span>' +
          '<span class="family-chip">' + escapeHTML((Schema.DISPLAY_FAMILIES[screen.board] || { label: screen.board }).label) + '</span>' +
          (screen.design ? '<span class="status-chip is-online"><i></i>Studio design</span>' : '<span class="status-chip is-legacy"><i></i>Board of the airport</span>') +
          '<span class="display-actions"><label class="design-pick">Design ' + select + '</label>' +
          (screen.design ? '<a class="player-link" href="' + escapeHTML(playAddress(screen.design, chosen ? chosen.family : screen.board, chosen ? chosen.base : screen.designBase, screen.gate)) + '" target="_blank" rel="noopener">▶ Look</a>' : '') +
          '</span></div>';
      }).join('');
      view.innerHTML = sectionShell('Displays', 'The TVs of ' + iata + ' in the Screens list, and what each one plays. A TV takes a new Design within about a minute.', '<button class="section-button" id="displaysRefresh">↻ Refresh</button>') +
        cloudNotice() +
        '<div class="section-stats"><div class="section-stat"><small>TVs at ' + escapeHTML(iata) + '</small><strong>' + screens.length + '</strong></div><div class="section-stat"><small>Playing a Studio design</small><strong>' + playing + '</strong></div><div class="section-stat"><small>Board of the airport</small><strong>' + (screens.length - playing) + '</strong></div><div class="section-stat"><small>Published designs</small><strong>' + Object.keys(cloud.docs).filter(function (id) { return cloud.docs[id].published; }).length + '</strong></div></div>' +
        (note ? '<div class="section-empty">' + escapeHTML(note) + '</div>' : screens.length ? '<div class="display-table">' + rows + '</div>' :
          '<div class="section-empty">No TV of ' + escapeHTML(iata) + ' is in the Screens list yet. A TV is added on the settings page, Screens, with the code it shows.</div>') +
        '<div class="section-note">● A TV whose Design is a Studio design plays its published version and follows any new one. Board of the airport sends it back. TVs are added, named and removed on the settings page (Screens), where the same Design choice is.</div>';
      showSection();
      $('#sectionBack').addEventListener('click', closeSection);
      bindCloudNotice(renderDisplaysWorkspace);
      $('#displaysRefresh').addEventListener('click', function () { refreshCloud().then(renderDisplaysWorkspace); });
      $$('[data-screen-design]').forEach(function (select) {
        select.addEventListener('change', function () {
          const screen = (cloud.screens || []).find(function (item) { return item.code === select.dataset.screenDesign; });
          if (!screen) return;
          select.disabled = true;
          const body = select.value ? { name: screen.name, airport: screen.airport, board: screen.board, gate: screen.gate, design: select.value } : normalLine(screen);
          api('PUT', '/api/screens/' + encodeURIComponent(screen.code), body).then(function (answer) {
            if (answer.status !== 200) { toast(cloudRefusal(answer, 'Not changed')); renderDisplaysWorkspace(); return; }
            Object.assign(screen, tvLine(screen.code, Object.assign({}, body, answer.data.screen)));
            draw('');
            toast(screen.name + (screen.design ? ' plays “' + (cloud.docs[screen.design] || { name: screen.design }).name + '”' : ' shows ' + normalWords(screen)) + ' within about a minute.');
          });
        });
      });
    };
    if (!cloud.signedIn) { draw('Sign in to see the TVs of ' + iata + '.'); return; }
    draw('Reading the screens of ' + iata + '…');
    loadScreensList().then(function () { draw(cloud.screens ? '' : cloud.screensError); });
  }

  function renderLiveWorkspace() {
    const dataView = dataPresentation();
    const screens = (cloud.screens || []).filter(function (screen) { return screen.airport === documentModel.airport.iata; });
    const playing = screens.filter(function (screen) { return screen.design; });
    const view = $('#studioSectionView');
    const checkedAt = dataHealth.checkedAt ? new Date(dataHealth.checkedAt).toLocaleTimeString() : 'On load';
    view.innerHTML = sectionShell('Live operations', 'Where the flights on the picture come from, and what the TVs of ' + documentModel.airport.iata + ' show.', '<button class="section-button" id="liveRefresh">↻ Refresh feeds</button>') +
      '<div class="section-stats"><div class="section-stat"><small>Flight feed</small><strong>' + escapeHTML(dataView.label) + '</strong></div><div class="section-stat"><small>Departure rows</small><strong>' + baseRows('departures').length + '</strong></div><div class="section-stat"><small>Arrival rows</small><strong>' + baseRows('arrivals').length + '</strong></div><div class="section-stat"><small>TVs playing a design</small><strong>' + playing.length + '</strong></div></div>' +
      '<div class="live-grid"><section class="live-panel"><h2>Data feeds</h2><div class="live-list">' +
      '<div><span>Flight source</span><strong>' + escapeHTML(dataHealth.source || 'preview') + '</strong></div>' +
      '<div><span>Last check</span><strong>' + escapeHTML(checkedAt) + '</strong></div>' +
      '<div><span>Access</span><strong>Read only</strong></div>' +
      '<div><span>Weather</span><strong>' + (weatherNow ? escapeHTML((weatherNow.temperature != null ? weatherNow.temperature + '°' + (weatherNow.unit || 'C') + ' · ' : '') + (weatherNow.condition || 'Preview')) : 'Not connected') + '</strong></div>' +
      (dataHealth.reason ? '<div><span>Last error</span><strong>' + escapeHTML(dataHealth.reason) + '</strong></div>' : '') +
      '</div><p style="margin:12px 0 0;color:#667085;font-size:11px;line-height:1.5">' + escapeHTML(dataView.detail) + '</p></section>' +
      '<section class="live-panel"><h2>TVs</h2><div class="live-list">' + (screens.length ? screens.map(function (screen) {
        return '<div><span>' + escapeHTML(screen.name) + '</span><strong>' + (screen.design ? 'Design: ' + escapeHTML((cloud.docs[screen.design] || { name: screen.design }).name) : 'Board of the airport') + '</strong></div>';
      }).join('') : '<div><span>' + escapeHTML(!cloud.signedIn ? 'Sign in to see the TVs' : cloud.screens ? 'No TV in the Screens list' : cloud.screensError || 'Reading the TVs…') + '</span><strong></strong></div>') + '</div></section></div>';
    showSection();
    $('#sectionBack').addEventListener('click', closeSection);
    if (cloud.signedIn && !cloud.screens && !cloud.screensError) loadScreensList().then(function () { if (openedSection === 'live') renderLiveWorkspace(); });
    $('#liveRefresh').addEventListener('click', function () {
      toast('Re-reading the ' + documentModel.airport.iata + ' feeds…');
      reloadData().then(function () { renderLiveWorkspace(); });
    });
  }

  function editStateDialog(sceneId) {
    const editing = sceneId ? documentModel.scenes.find(function (scene) { return scene.id === sceneId; }) : null;
    const isDefault = editing && editing.id === 'default';
    const removable = editing && DEFAULT_SCENE_IDS.indexOf(editing.id) === -1;
    const rule = editing && editing.rule || { kind: 'none' };
    const conditionOptions = Schema.SCENE_RULE_CONDITIONS.map(function (item) {
      return '<option value="' + item.id + '"' + (rule.condition === item.id ? ' selected' : '') + '>' + escapeHTML(item.label) + '</option>';
    }).join('');
    $('#studioDialogContent').innerHTML = '<h2 class="dialog-title">' + (editing ? 'State · ' + escapeHTML(editing.label) : 'Add a state') + '</h2>' +
      '<p class="dialog-copy">' + (isDefault
        ? 'Default is the fallback layout — it shows whenever no other state\'s rule matches, and it has no rule of its own.'
        : 'A state is its own design over the same modules. With a rule, a TV switches to it by itself, and back when the rule no longer fits. Without one, no TV shows it.') + '</p>' +
      '<div class="field"><label>State name</label><input id="sceneName" maxlength="40" value="' + escapeHTML(editing ? editing.label : '') + '"' + (isDefault ? ' disabled' : '') + ' placeholder="Weather hold"></div>' +
      (isDefault ? '' :
        '<div class="field" style="margin-top:10px"><label>Switches on</label><select id="sceneRuleKind">' +
        '<option value="none"' + (rule.kind === 'none' ? ' selected' : '') + '>Never by itself: only here, to look at it</option>' +
        '<option value="data"' + (rule.kind === 'data' ? ' selected' : '') + '>Data — when the flight feed matches</option>' +
        '<option value="time"' + (rule.kind === 'time' ? ' selected' : '') + '>Time — during a daily window</option></select></div>' +
        '<div class="field" style="margin-top:10px" id="sceneConditionField"' + (rule.kind !== 'data' ? ' hidden' : '') + '><label>Condition</label><select id="sceneCondition">' + conditionOptions + '</select></div>' +
        '<div class="field-grid" style="margin-top:10px" id="sceneTimeFields"' + (rule.kind !== 'time' ? ' hidden' : '') + '><div class="field"><label>From</label><input id="sceneFrom" placeholder="22:00" value="' + escapeHTML(rule.from || '22:00') + '"></div><div class="field"><label>Until</label><input id="sceneTo" placeholder="05:00" value="' + escapeHTML(rule.to || '05:00') + '"></div></div>' +
        '<div class="field" style="margin-top:10px"><label>Priority when several rules match</label><input id="scenePriority" type="number" min="1" max="99" value="' + (editing ? editing.priority : 50) + '"></div>') +
      '<div class="dialog-actions">' + (removable ? '<button class="button button-secondary" id="sceneDelete" type="button" style="margin-right:auto;border-color:#5f2224;color:#ff9a9d">Delete state</button>' : '') +
      '<button class="button button-secondary" value="close">Cancel</button><button class="button button-primary" id="sceneSave" type="button">' + (editing ? 'Save state' : 'Add state') + '</button></div>';
    $('#studioDialog').showModal();
    if (!isDefault) {
      $('#sceneRuleKind').addEventListener('change', function () {
        $('#sceneConditionField').hidden = this.value !== 'data';
        $('#sceneTimeFields').hidden = this.value !== 'time';
      });
    }
    if (!editing) $('#sceneName').focus();
    if (removable) $('#sceneDelete').addEventListener('click', function () {
      documentModel.scenes = documentModel.scenes.filter(function (scene) { return scene.id !== editing.id; });
      if (selectedScene === editing.id) selectedScene = 'default';
      $('#studioDialog').close();
      renderScenes(); renderModulesPane(); renderCanvas(); renderInspector();
      saveDraft('State removed.');
    });
    $('#sceneSave').addEventListener('click', function () {
      const label = isDefault ? 'Default' : $('#sceneName').value.trim();
      if (!label) { toast('Give the state a name.'); return; }
      const rulePatch = isDefault ? { kind: 'none' } : {
        kind: $('#sceneRuleKind').value,
        condition: $('#sceneCondition').value,
        from: $('#sceneFrom').value.trim(),
        to: $('#sceneTo').value.trim()
      };
      const priority = isDefault ? 10 : Number($('#scenePriority').value) || 50;
      if (editing) {
        const updated = Schema.normalizeScene({ id: editing.id, label: label, priority: priority, rule: rulePatch, overrides: editing.overrides }, 0);
        documentModel.scenes = documentModel.scenes.map(function (scene) { return scene.id === editing.id ? updated : scene; });
      } else {
        const id = 'scene_' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        if (documentModel.scenes.some(function (scene) { return scene.id === id; })) { toast('That state already exists.'); return; }
        documentModel.scenes.push(Schema.normalizeScene({ id: id, label: label, priority: priority, rule: rulePatch }, 0));
        stateMode = 'manual';
        selectedScene = id;
      }
      $('#studioDialog').close();
      renderScenes(); renderModulesPane(); renderCanvas(); renderInspector();
      saveDraft(editing ? 'State saved.' : 'State added.');
    });
  }

  function toast(message) {
    if (hushed) return;
    const node = $('#studioToast'); node.textContent = message; node.classList.add('is-visible');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { node.classList.remove('is-visible'); }, Math.max(2600, message.length * 55));
  }

  function escapeHTML(value) {
    return Render.escapeHTML(value);
  }

  /* ── THE EASY WAY (v24278) ─────────────────────────────────────────── */
  // For someone who never saw this page. Three views of the same Studio:
  //   start    "What do you want to make?": four kinds of screen, each drawn
  //            by the renderer of the TVs, and the designs there are
  //   simple   one design, one panel with plain words, one green button
  //   full     More tools: everything the Studio has, as before
  // "Put it on a TV" is one window that asks one thing at a time: the sign-in
  // (only when signed out), the words a language still lacks, which TV. Esc
  // closes what is on top, then goes one page back, as the Back buttons do.
  // Words that staff type need the languages the screen shows, and no others
  // (Render.languagesOf): a ready message fills all nine, typed ones are
  // filled in by a person, and nothing here translates.

  const VIEW_KEY = 'orion_studio_view:v1';
  const ALL_AIRLINES_KEY = 'orion_studio_all_airlines:v1';
  const SETTINGS_PAGE = 'https://settings.orionconnected.com/';
  const KINDS = [
    { family: 'fids', label: 'Flight list' },
    { family: 'gids', label: 'Gate' },
    { family: 'bids', label: 'Baggage belt' },
    { family: 'checkin', label: 'Check-in' }
  ];
  const PLAIN_NAMES = {
    'airport-header': 'Top bar', 'flight-table': 'Flight list', advertisement: 'Advert', weather: 'Weather and message',
    'gate-flight': 'Flight at the gate', 'destination-weather': 'Weather at the destination', 'boarding-state': 'Message',
    'claim-table': 'Baggage list', 'belt-hero': 'Next belt', 'oversize-message': 'Message',
    'airline-brand': 'Airline', 'flight-assignment': 'Flights', 'counter-status': 'Counters', 'queue-guidance': 'Queue message', 'passenger-message': 'Message',
    'ramp-milestones': 'Unloading', 'transfer-bags': 'Transfer bags', 'belt-health': 'Belt check', 'passenger-preview': 'Passenger screen',
    text: 'Words', box: 'Colour box', image: 'Picture', clock: 'Clock'
  };
  const WORD_LABELS = {
    text: 'Words', headline: 'Big words', title: 'Title', brandName: 'Airport name', ticker: 'Message', counters: 'Words for the counters', body: 'Message'
  };
  // the two lines of a check-in message: the one to write first, and a small one
  const PART_LABELS = { 'passenger-message': { title: 'Message', body: 'More words after it' }, advertisement: { body: 'Small words' } };
  const COLOURS = [['#ffffff', 'White'], ['#f9c20b', 'Yellow'], ['#8ecae6', 'Light blue'], ['#2f8df4', 'Blue'], ['#1fa65a', 'Green'], ['#d64545', 'Red'], ['#0b2545', 'Dark blue'], ['#000000', 'Black']];
  const SIZES = [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']];
  const WORD_SIZES = { text: { small: 2, medium: 3.2, large: 5 }, clock: { small: 3.2, medium: 5, large: 8 } };
  const BOX_SIZES = { small: 14, medium: 26, large: 45 };
  const COUNTERS_MOST = 12;

  /* Where things are ------------------------------------------------------ */

  // The address the start page goes back to: the settings page when it was
  // opened from there (?from=settings), else the board of the airport. A name
  // from this list only, never an address from the link.
  function backAddress(search, iata) {
    const asked = new URLSearchParams(search || '');
    const from = asked.get('from');
    if (from === 'settings') return SETTINGS_PAGE + '?ap=' + encodeURIComponent(iata);
    const page = from === 'gids' || from === 'bids' ? from : 'fids';
    const gate = String(asked.get('gate') || '').toUpperCase();
    return '../' + page + '?ap=' + encodeURIComponent(iata) + (page === 'gids' && /^[A-Z]?[0-9]{1,3}[A-Z]?$/.test(gate) ? '&gate=' + gate : '');
  }

  function leaveStudio() {
    const address = backAddress(location.search, airportContext.iata);
    const go = function () {
      if (address.indexOf(SETTINGS_PAGE) !== 0) { location.href = address; return; }
      // the settings page opened this in a new tab: closing it is the way
      // back; a tab the browser will not close goes there instead
      try { window.close(); } catch (error) {}
      setTimeout(function () { location.href = address; }, 200);
    };
    // a change still on its way to the airport copy goes first, two seconds at most
    Promise.race([sendWaitingSave(), new Promise(function (done) { setTimeout(done, 2000); })]).then(go, go);
  }

  // the address names the design that is open, so a reload opens it again
  function nameAddress(id) {
    try {
      const params = new URLSearchParams(location.search);
      params.delete('doc');
      if (id) params.set('design', id); else params.delete('design');
      const query = params.toString();
      history.replaceState(history.state, '', location.pathname + (query ? '?' + query : ''));
    } catch (error) {}
  }

  // THE BACK BUTTON OF THE BROWSER goes from a design to the start page, as
  // Esc and "All screens" do: opening a design adds one step to the history
  // of the tab, and the step behind it is the start page.
  function editing() { try { return !!history.state && history.state.studio === 'edit'; } catch (error) { return false; } }
  let leaving = false;         // the step back of "All screens" is under way: the browser takes a moment for it
  function enterEditing() {
    if (editing()) return;
    try { nameAddress(''); history.pushState({ studio: 'edit' }, '', location.href); } catch (error) {}
  }
  function onHistory() {
    if (leaving) {
      leaving = false;
      // a design opened in that moment stays open, with a step of its own
      if (view !== 'start') { enterEditing(); nameAddress(untouched() ? '' : documentModel.id); }
      return;
    }
    if (editing()) {
      // Forward: the design it names again, when it is still there
      const id = new URLSearchParams(location.search).get('design') || '';
      if (view === 'start' && id && yourDesigns().some(function (entry) { return entry.id === id; })) openDesign(id);
      return;
    }
    if (view === 'start') return;
    if (anyWindowOpen()) {
      // what is on top goes first, as with Esc; a window that is busy stays
      const id = new URLSearchParams(location.search).get('design') || (untouched() ? '' : documentModel.id);
      try { history.pushState({ studio: 'edit' }, '', location.href); } catch (error) {}
      nameAddress(id);
      const preview = $('.studio-preview-overlay');
      if (preview) preview.closePreview();
      else if ($('#studioDialog').open) $('#studioDialog').close();
      else if (!$('#easyDialog').dataset.busy) easyClose();
      return;
    }
    goStart();
  }

  function rememberedView() {
    try { return localStorage.getItem(VIEW_KEY) === 'full' ? 'full' : 'simple'; } catch (error) { return 'simple'; }
  }

  function showView(next) {
    const was = view;
    if (onBoard() && next === 'full') next = 'simple';
    if (next === 'start' && was !== 'start' && onBoard()) boardEditor.leave();
    view = next;
    if (next !== 'start') { if (!onBoard()) { try { localStorage.setItem(VIEW_KEY, next); } catch (error) {} } boardEditor.rest(); enterEditing(); }
    $('#easyStart').hidden = next !== 'start';
    $('#studioApp').hidden = next === 'start';
    $('#studioApp').classList.toggle('is-simple', next === 'simple');
    $('#studioApp').classList.toggle('is-board', onBoard());
    closeSection();
    if (next === 'start') { if (!leaving) { if (editing()) { leaving = true; history.back(); } else nameAddress(''); } renderStart(); window.scrollTo(0, 0); return; }
    if (was !== next) {
      selectedModuleId = firstPick();
      // the simple view shows and changes the design itself, not a state of it
      if (next === 'simple') { stateMode = 'manual'; selectedScene = 'default'; previewLanguage = mainLanguage(); }
    }
    nameAddress(untouched() ? '' : documentModel.id);
    render();
    updateSaveState();
  }

  function goStart() {
    saveDraft();
    dropUnchanged();
    showView('start');
    $('#easyStartTitle').focus({ preventScroll: true });
    if (cloudTimer) sendWaitingSave().then(function () { if (view === 'start') renderStart(); });
  }

  function anyWindowOpen() { return !!($('#easyDialog').open || $('#studioDialog').open || $('.studio-preview-overlay')); }

  function isField(node) {
    const tag = node && node.tagName ? node.tagName.toLowerCase() : '';
    if (tag === 'textarea' || tag === 'select' || node && node.isContentEditable) return true;
    return tag === 'input' && ['button', 'checkbox', 'radio', 'submit', 'range', 'file'].indexOf(node.type) === -1;
  }

  // Esc, one thing at a time: a field of the page, or one somebody typed in, is
  // only left; an open window closes itself (the browser does it); the rest is
  // stepBack. A window opens with the cursor in its first field, so while
  // nothing is typed the first Esc closes it. What was typed there, and is kept
  // nowhere yet, is not lost without a word: the second Esc closes it.
  let typedHere = '';   // '' | 'typed' | 'said'
  // (words in the languages are kept as they are typed; a search is nothing to keep)
  function typedInWindow(event) { if (!event.target.closest('[data-nine],[type="search"]')) typedHere = 'typed'; }
  function onEscape(event) {
    if (event.key !== 'Escape' || event.repeat || event.isComposing) return;
    const box = ['#easyDialog', '#studioDialog'].map(function (id) { return $(id); }).find(function (dialog) { return dialog.open; });
    if (box) {
      if (typedHere !== 'typed' || box.dataset.busy) return;
      event.preventDefault();
      if (isField(event.target)) event.target.blur();
      typedHere = 'said';
      const old = $('[data-esc]', box), foot = $('.easy-foot,.dialog-actions', box);
      if (old) old.remove();
      const line = document.createElement('p');
      line.className = 'easy-error'; line.dataset.esc = ''; line.setAttribute('role', 'alert');
      line.textContent = 'This is not kept yet. Press Esc again to close.';
      foot.parentNode.insertBefore(line, foot);
      line.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (isField(event.target)) { event.preventDefault(); event.target.blur(); return; }
    event.preventDefault();
    stepBack();
  }

  function stepBack() {
    const preview = $('.studio-preview-overlay');
    if (preview) { preview.closePreview(); return; }
    if (closeMenu()) return;
    if (view === 'start') { leaveStudio(); return; }
    if (!$('#studioSectionView').hidden) { closeSection(); return; }
    if (onBoard() && boardEditor.back()) return;
    if (selectedModuleId) { selectedModuleId = null; renderModulesPane(); renderCanvas(); renderInspector(); return; }
    goStart();
  }

  /* The start page ------------------------------------------------------- */

  // a design as the TVs draw it, small: the Studio's own renderer, with the
  // example flights
  function pictureOf(doc) {
    if (Boards.isBoard(doc)) return boardEditor.pictureHtml(doc);
    const open = documentModel;
    documentModel = doc;
    const two = doc.family === 'checkin' ? checkinPair(doc) : null;
    const lead = languageOf(two ? two[0] : 'en');
    try {
      return '<span class="scene-thumb" aria-hidden="true" style="aspect-ratio:' + doc.canvas.width + ' / ' + doc.canvas.height + ';--canvas-w:' + doc.canvas.width + '">' +
        Render.canvasHTML(doc, renderContext({ editing: false, selectedId: null, scene: 'default', sceneLabel: '', showGrid: false, showSafe: false, dataBadge: '', language: two ? two[0] : 'en', languages: two || undefined, clock: clockNow(two ? two[0] : 'en'), direction: lead.direction || 'ltr' })) + '</span>';
    } finally { documentModel = open; }
  }
  // The small pictures of check-in screens, drawn again in their places when
  // the record of the airport (its colours, its languages) or its logo comes in,
  // a moment after the page does.
  let recordDrawn = '';
  function recordNow() { return Render.airportLook(airportContext.iata); }
  function drawCheckinPictures() {
    if (recordDrawn === recordNow()) return;
    recordDrawn = recordNow();
    const put = function (spot, doc) {
      const old = spot && spot.querySelector('.scene-thumb');
      if (!old) return;
      old.outerHTML = pictureOf(doc);
      Render.fitText(spot.querySelector('.scene-thumb'));
    };
    put($('#easyKinds [data-make="checkin"]'), startDocument('checkin', false, 'Check-in'));
    $$('#easyDesigns [data-picture]').forEach(function (spot) {
      const id = spot.dataset.picture;
      const entry = yourDesigns().find(function (item) { return item.id === id; });
      const doc = entry && (entry.local ? wordsToMaps(Schema.normalizeDocument(entry.local)) : copiesRead[entry.id + '|' + entry.at]);
      if (doc && doc !== 'none' && doc.family === 'checkin') put(spot, doc);
    });
  }

  // "Check-in", then "Check-in 2": a name nothing else has
  function freshName(wanted, taken) {
    const used = taken.map(function (name) { return String(name || '').trim().toLowerCase(); });
    let name = wanted;
    for (let number = 2; used.indexOf(name.toLowerCase()) !== -1; number += 1) name = wanted + ' ' + number;
    return name;
  }

  function makeNew(family, blank) {
    const kind = KINDS.find(function (item) { return item.family === family; });
    const wanted = blank ? 'Empty screen' : family === 'gids' && gateAsked() ? 'Gate ' + gateAsked() : kind.label;
    startFresh(startDocument(family, blank, freshName(wanted, yourDesigns().map(function (entry) { return entry.name; }))));
    showView(blank || !Boards.isBoard(documentModel) ? rememberedView() : 'simple');
  }

  // what a card of the start page makes: the board the airport has today, or
  // the Studio's own check-in screen, or an empty screen
  function startDocument(family, blank, name) {
    return !blank && Boards.FAMILIES.indexOf(family) !== -1 ? Boards.newDocument(Schema, { airport: airportContext, family: family, name: name })
      : Schema.newDocument({ airport: airportContext, family: family, blank: !!blank, name: name });
  }

  // a flight list, a gate or a belt the Studio drew itself, from before the
  // designs stood on the real boards: it opens as it always did
  function olderKind(doc) {
    return !!doc && doc !== 'none' && !Boards.isBoard(doc) && Boards.FAMILIES.indexOf(doc.family) !== -1 && (doc.modules || []).some(function (module) { return ['text', 'image', 'clock', 'box'].indexOf(module.type) === -1; });
  }

  // every design of the airport: the ones it keeps and the ones in this browser
  function yourDesigns() {
    const list = {};
    const gone = {};
    loadDocuments().forEach(function (entry) {
      if (nothingIn(entry)) gone[entry.id] = true;
      else if (entry && entry.id) list[entry.id] = { id: entry.id, name: entry.name, family: entry.family, at: Date.parse(entry.updatedAt || '') || 0, local: entry };
    });
    Object.keys(cloud.docs).forEach(function (id) {
      const saved = cloud.docs[id];
      const mine = list[id];
      if (gone[id]) return;
      if (mine && copyHereIsNewest(mine.local)) { mine.at = Math.max(mine.at, Number(saved.updatedAt) || 0); return; }
      list[id] = { id: id, name: saved.name, family: saved.family, at: Number(saved.updatedAt) || 0, local: null };
    });
    return Object.keys(list).map(function (id) { return list[id]; }).sort(function (a, b) { return b.at - a.at; });
  }

  // As settleOpenDocument weighs the design that is open: the copy here is
  // the newest when the airport copy is the one this browser last sent or took.
  function copyHereIsNewest(entry) {
    const saved = entry && cloud.docs[entry.id];
    if (!saved) return !!entry;
    const synced = syncedTimes(documentModel.airport)[entry.id];
    return synced ? synced === saved.updatedAt : (Date.parse(entry.updatedAt || '') || 0) >= (saved.updatedAt || 0);
  }

  // One plain line: where a design is.
  function designStatus(id, saved, screens) {
    const on = (screens || []).filter(function (screen) { return screen.design === id; }).map(function (screen) { return screen.name; });
    if (on.length) return 'On TV: ' + on.slice(0, 2).join(', ') + (on.length > 2 ? ' and ' + (on.length - 2) + ' more' : '');
    if (!saved) return 'Only on this computer';
    // on the website (its tag says so), the TVs with no design of their own show it too
    return screens && !onWebsite(id) ? 'Saved, not on a TV' : 'Saved';
  }

  function screensHere() {
    return cloud.screens ? cloud.screens.filter(function (screen) { return screen.airport === airportContext.iata; }) : null;
  }

  // the copies of the airport that this browser has not got, read one after another
  const copiesRead = {};
  let readingCopies = false;
  function readCopies(list) {
    const wanted = list.filter(function (entry) { return !entry.local && !copiesRead[entry.id + '|' + entry.at]; }).slice(0, 30);
    if (!wanted.length || readingCopies) return;
    readingCopies = true;
    wanted.reduce(function (chain, entry) {
      return chain.then(function () {
        if (view !== 'start') return null;
        return api('GET', '/api/studio/designs/' + encodeURIComponent(airportContext.iata) + '/' + encodeURIComponent(entry.id)).then(function (answer) {
          if (answer.status !== 200 || !answer.data.document) { copiesRead[entry.id + '|' + entry.at] = 'none'; return; }
          copiesRead[entry.id + '|' + entry.at] = wordsToMaps(Schema.normalizeDocument(answer.data.document));
          const spot = $('#easyDesigns [data-picture="' + entry.id + '"]');
          if (spot) { spot.innerHTML = pictureOf(copiesRead[entry.id + '|' + entry.at]); Render.fitText(spot.firstChild); boardEditor.fill(); }
          const older = $('#easyDesigns [data-older="' + entry.id + '"]');
          if (older) older.hidden = !olderKind(copiesRead[entry.id + '|' + entry.at]);
        });
      });
    }, Promise.resolve()).then(function () { readingCopies = false; });
  }

  let kindPictures = null;
  let picturesShown = '';
  function renderStart() {
    const iata = airportContext.iata;
    $('#easyLeave').href = backAddress(location.search, iata);
    $('#easyLeave').textContent = new URLSearchParams(location.search).get('from') === 'settings' ? '← Back to the settings' : '← Back to the board';
    $('#easyWhere').textContent = 'Screens of ' + iata;
    renderAccount();
    if (!kindPictures) {
      recordDrawn = recordNow();
      kindPictures = KINDS.map(function (kind) { return pictureOf(startDocument(kind.family, false, kind.label)); });
      $('#easyKinds').innerHTML = KINDS.map(function (kind, index) {
        return '<button type="button" class="easy-kind" data-make="' + kind.family + '">' + kindPictures[index] + '<strong>' + kind.label + '</strong></button>';
      }).join('');
      $$('#easyKinds .scene-thumb').forEach(function (thumb) { Render.fitText(thumb); });
      $$('#easyKinds [data-make]').forEach(function (button) { button.addEventListener('click', function () { makeNew(button.dataset.make); }); });
    }
    const list = yourDesigns();
    const screens = screensHere();
    const checking = !!(Sign && Sign.token) && !cloud.loaded;
    const note = checking ? '' : cloud.failed ? '<p class="easy-line is-bad">The designs kept for ' + escapeHTML(iata) + ' could not be read just now. <button type="button" class="easy-link" data-start="again">Try again</button></p>'
      : !cloud.signedIn && list.length ? '<p class="easy-line">Sign in to keep them for ' + escapeHTML(iata) + '. <button type="button" class="easy-link" data-start="signin">Sign in</button></p>' : '';
    const cards = list.map(function (entry) {
      const status = checking ? 'Checking…' : designStatus(entry.id, cloud.docs[entry.id], screens);
      const behind = checking ? [] : tvsBehind(entry.id);
      const site = !checking && onWebsite(entry.id), siteOld = site && siteBehind(entry.id);
      const doc = entry.local ? wordsToMaps(Schema.normalizeDocument(entry.local)) : copiesRead[entry.id + '|' + entry.at];
      return {
        picture: '<button type="button" class="easy-picture" data-open="' + escapeHTML(entry.id) + '" data-picture="' + escapeHTML(entry.id) + '" tabindex="-1" aria-hidden="true">' +
          (doc && doc !== 'none' ? pictureOf(doc) : '<span class="scene-thumb" style="aspect-ratio:16 / 9"></span>') + '</button>',
        about: '<h3>' + escapeHTML(entry.name || 'No name') + '</h3><p class="easy-status' + (/^On TV/.test(status) ? ' is-on' : '') + '">' + escapeHTML(status) +
          (site ? '<small class="easy-site">On the website</small>' : '') +
          '<small class="easy-older" data-older="' + escapeHTML(entry.id) + '"' + (olderKind(doc) ? '' : ' hidden') + '>Older kind</small></p>' +
          (cloud.refused[entry.id] ? '<p class="easy-why">' + escapeHTML(iata + ' did not keep it: ' + cloud.refused[entry.id].why) + '.</p>'
            : siteOld ? '<p class="easy-line easy-under">' + SITE_OLDER + ' <button type="button" class="easy-link" data-send="' + escapeHTML(entry.id) + '">' + SITE_UPDATE + '</button></p>'
            : behind.length ? '<p class="easy-line easy-under">' + behindLine(behind) + ' <button type="button" class="easy-link" data-send="' + escapeHTML(entry.id) + '">' + escapeHTML(sendWords(behind)) + '</button></p>' : '') +
          '<div class="easy-row"><button type="button" class="easy-button" data-open="' + escapeHTML(entry.id) + '">Open</button>' +
          '<button type="button" class="easy-button easy-go" data-put="' + escapeHTML(entry.id) + '">' + (entry.family === 'baggage' ? 'Show it' : 'Put it on the board') + '</button>' +
          '<span class="easy-menu-at"><button type="button" class="easy-button easy-dots" data-menu="' + escapeHTML(entry.id) + '" aria-label="More for ' + escapeHTML(entry.name || 'No name') + '" aria-haspopup="true" aria-expanded="false">⋯</button></span></div>'
      };
    });
    // Drawn again while the server answers: a card whose picture is the same
    // keeps it, and only its words are written anew.
    const shown = cards.map(function (card) { return card.picture; }).join('|');
    const there = $$('#easyDesigns .easy-about');
    if (list.length && shown === picturesShown && there.length === cards.length) {
      $('#easyDesigns .easy-note').innerHTML = note;
      there.forEach(function (about, index) { about.innerHTML = cards[index].about; });
    } else {
      $('#easyDesigns').innerHTML = '<div class="easy-note">' + note + '</div>' + (list.length ? '<div class="easy-grid">' + cards.map(function (card) {
        return '<article class="easy-design">' + card.picture + '<div class="easy-about">' + card.about + '</div></article>';
      }).join('') + '</div>' : checking ? '<p class="easy-line">Looking for your designs…</p>' : '<p class="easy-line">Nothing yet. What you make shows up here.</p>');
    }
    picturesShown = shown;
    $$('#easyDesigns .scene-thumb').forEach(function (thumb) { Render.fitText(thumb); });
    $$('#easyDesigns [data-open]').forEach(function (button) { button.onclick = function () { openDesign(button.dataset.open); }; });
    $$('#easyDesigns [data-put]').forEach(function (button) { button.addEventListener('click', function () {
      takeDesign(button.dataset.put).then(function (ok) { if (ok) putOnTv(); });
    }); });
    $$('#easyDesigns [data-send]').forEach(function (button) { button.addEventListener('click', function () { sendChange(button.dataset.send); }); });
    $$('#easyDesigns [data-menu]').forEach(function (button) { button.addEventListener('click', function () { openMenu(button); }); });
    $$('#easyDesigns [data-start]').forEach(function (button) { button.addEventListener('click', function () {
      if (button.dataset.start === 'again') { cloud.loaded = false; renderStart(); refreshCloud(); } else signInDialog();
    }); });
    readCopies(list);
    boardEditor.fill();
  }

  function renderAccount() {
    const button = $('#easyAccount');
    // signed in on this computer, and the server has not said who yet
    const asking = !!(Sign && Sign.token) && !cloud.loaded;
    button.disabled = asking;
    button.textContent = asking ? 'One moment…' : cloud.signedIn ? cloud.who || 'Signed in' : 'Sign in';
    button.title = cloud.signedIn ? 'Sign out' : '';
  }

  function accountClick() {
    if (!cloud.signedIn) { signInDialog(); return; }
    easyWindow('Sign out?', '<p>Your saved designs stay for ' + escapeHTML(airportContext.iata) + '. New changes stay on this computer until you sign in again.</p>', [['Stay signed in', easyClose], ['Sign out', function () {
      easyClose();
      Sign.logout();
      refreshCloud().then(function () { toast('Signed out.'); });
    }, 'go']]);
  }

  // the design picked becomes the one that is open: the newest copy of it
  function takeDesign(id) {
    const here = loadDocuments().find(function (entry) { return entry && entry.id === id; });
    const newest = here && copyHereIsNewest(here);
    if (documentModel.id === id && newest) return Promise.resolve(true);
    return (newest ? Promise.resolve(wordsToMaps(Schema.normalizeDocument(here))) : fetchDocument(id)).then(function (entry) {
      if (!entry) { toast('That design could not be opened just now. Try again.'); return false; }
      const saved = cloud.docs[id];
      adoptDocument(entry);
      if (!newest && saved) markSynced(entry, saved.updatedAt);
      // one the airport did not keep is sent again when it is opened
      if (cloud.refused[id]) scheduleCloudSave();
      return true;
    });
  }

  function openDesign(id) {
    return takeDesign(id).then(function (ok) { if (ok) showView(rememberedView()); return ok; });
  }

  function closeMenu() {
    const menu = $('.easy-menu');
    if (!menu) return false;
    const button = $('[data-menu]', menu.parentNode);
    menu.remove();
    if (button) { button.setAttribute('aria-expanded', 'false'); button.focus(); }
    return true;
  }

  function openMenu(button) {
    const id = button.dataset.menu;
    const wasOpen = button.getAttribute('aria-expanded') === 'true';
    closeMenu();
    if (wasOpen) return;
    const menu = document.createElement('div');
    menu.className = 'easy-menu';
    const on = cloud.canChange ? tvsWith(id) : [];
    menu.innerHTML = (on.length ? '<button type="button" data-menu-do="off">Take it off ' + (on.length === 1 ? escapeHTML(on[0].name) : 'a TV') + '</button>' : '') +
      '<button type="button" data-menu-do="copy">Copy</button><button type="button" data-menu-do="delete">Delete</button>';
    button.parentNode.appendChild(menu);
    button.setAttribute('aria-expanded', 'true');
    if (on.length) $('[data-menu-do="off"]', menu).addEventListener('click', function () { closeMenu(); if (on.length === 1) askOff(on[0]); else offWhich(id); });
    $('[data-menu-do="copy"]', menu).addEventListener('click', function () { closeMenu(); copyDesign(id); });
    $('[data-menu-do="delete"]', menu).addEventListener('click', function () { closeMenu(); askDelete(id); });
    $('button', menu).focus();
  }

  // the TVs of the airport that show a design
  function tvsWith(id) { return (screensHere() || []).filter(function (screen) { return screen.design === id; }); }

  // THE TVS THAT STILL SHOW AN EARLIER VERSION. A TV plays the version that was
  // put on it; what is changed afterwards is kept for the airport alone. The
  // two copies of the server are laid side by side, so a change that was taken
  // back is none, and neither is a save without a change or a new name.
  // A copy that could not be read is asked for again, but not at once.
  const copiesKept = {}, COPY_AGAIN_MS = 30000;
  function keepCopy(which, id, mark, doc) { if (doc) copiesKept[which + '|' + id] = { mark: mark, doc: doc }; }
  function copyOf(which, id, mark) {
    const key = which + '|' + id, have = copiesKept[key];
    if (have && have.mark === mark && !(have.failed && Date.now() - have.failed > COPY_AGAIN_MS)) return have.doc;
    copiesKept[key] = { mark: mark, doc: null };
    copiesKept[key].read = api('GET', '/api/studio/' + which + '/' + encodeURIComponent(airportContext.iata) + '/' + encodeURIComponent(id)).then(function (answer) {
      if (copiesKept[key].mark !== mark) return;
      if (answer.status !== 200 || !answer.data.document || (which === 'live' && answer.data.version !== mark)) { copiesKept[key].failed = Date.now(); return; }
      keepCopy(which, id, mark, answer.data.document);
      if (view === 'start') renderStart(); else updateSaveState();
    });
    return null;
  }
  function asDrawn(doc) { return JSON.stringify(Object.assign(wordsToMaps(Schema.normalizeDocument(JSON.parse(JSON.stringify(doc)))), { updatedAt: '', status: '', name: '' })); }
  function tvsBehind(id) {
    const on = cloud.canChange ? tvsWith(id) : [];
    return on.length && changedSince(id) ? on : [];
  }
  // what is saved differs from what was published (both copies read first)
  function changedSince(id) {
    const saved = cloud.docs[id], live = saved && saved.published;
    if (!live || !(saved.updatedAt > live.publishedAt)) return false;
    const now = copyOf('designs', id, saved.updatedAt), then = copyOf('live', id, live.version);
    return !!(now && then && asDrawn(now) !== asDrawn(then));
  }
  // v24283 — the same for the board of the airport on the website
  function siteBehind(id) { return !!cloud.canChange && onWebsite(id) && changedSince(id); }
  // Before the window of the green button says what the website shows: a change
  // that waits is saved now, and the two copies are read (siteBehind). Nothing
  // to do for a design that is not on the website.
  function siteKnown() {
    const id = documentModel.id;
    if (!siteCan() || !onWebsite(id)) return Promise.resolve();
    return sendWaitingSave().then(function () {
      siteBehind(id);
      return Promise.all(['designs', 'live'].map(function (which) { return (copiesKept[which + '|' + id] || {}).read; }));
    }).catch(function () {});
  }
  function behindLine(on) { return on.length === 1 ? 'The TV still shows the earlier version.' : 'The TVs still show the earlier version.'; }
  function sendWords(on) { return 'Send the change to ' + (on.length === 1 ? on[0].name : 'the TVs'); }
  // Sent the way a design is put on a TV (tvNext): the sign-in and the words
  // are asked for when they lack, and then it is published. No TV is picked:
  // the ones that show it take the new version by themselves.
  function sendChange(id) { return takeDesign(id).then(function (ok) { if (ok) putOnTv(true); }); }
  // Which TVs show it is read again first: the page may have been open a while.
  function tvSend(error) {
    const id = documentModel.id;
    const send = function () {
      const known = cloud.screens;
      easyBusy('Sending…');
      loadScreensList().then(function () {
        if (!cloud.screens) cloud.screens = known;
        const on = tvsWith(id), site = onWebsite(id);
        if (cloud.screens && !on.length && !site) {
          if (view === 'start') renderStart(); else updateSaveState();
          easyWindow('No TV shows it now', '<p>It was taken off since you opened this page. Your design is kept.</p>', [['Close', easyClose], ['Put it on the board', function () { putOnTv(); }, 'go']]);
          return;
        }
        publishOnce().then(function (ok) {
          if (!ok) { notPublished(tvSend); return; }
          if (view === 'start') renderStart(); else updateSaveState();
          const who = site ? 'The website' + (on.length ? ' and ' + (on.length === 1 ? on[0].name : 'the TVs') + ' show' : ' shows') : on.length === 1 ? on[0].name + ' shows' : 'The TVs show';
          easyWindow('Done', '<p class="easy-done">' + escapeHTML(who) + ' the change within about a minute.</p>', [['Close', easyClose, 'go']]);
        });
      });
    };
    easyWindow(onWebsite(id) ? SITE_UPDATE : 'Send the change', error ? errorLine(error) : '<p>One moment…</p>', [['Cancel', easyClose], [error ? 'Try again' : onWebsite(id) ? SITE_UPDATE : sendWords(tvsWith(id)), send, 'go']]);
    if (!error) send();
  }

  // Off a TV, at any time after it was put on it: which one, then it is asked
  // once, with what the TV will show.
  function offWhich(id) {
    const on = tvsWith(id);
    easyWindow('Take it off which TV?', '<div class="easy-list">' + on.map(function (screen, index) {
      return '<button type="button" class="easy-choice" data-off="' + index + '"><strong>' + escapeHTML(screen.name) + '</strong><small>Goes back to ' + escapeHTML(normalWords(screen)) + '</small></button>';
    }).join('') + '</div>', [['Cancel', easyClose]]);
    $$('#easyDialogBody [data-off]').forEach(function (button) { button.addEventListener('click', function () { askOff(on[Number(button.dataset.off)], function () { offWhich(id); }); }); });
  }
  function askOff(screen, back) {
    const draw = function (error) {
      easyWindow('Take it off ' + screen.name + '?', '<p>' + escapeHTML(screen.name) + ' goes back to ' + escapeHTML(normalWords(screen)) + '. Your design is kept.</p>' + errorLine(error),
        [[back ? 'Back' : 'Cancel', back || easyClose], ['Take it off ' + screen.name, function () {
          easyBusy('Taking it off…');
          putNormalBack(screen).then(function (problem) { if (problem) draw(problem); else offDone(screen); });
        }, 'go']]);
    };
    draw('');
  }
  function offDone(screen) {
    easyWindow('Done', '<p class="easy-done">' + escapeHTML(screen.name) + ' shows ' + escapeHTML(normalWords(screen)) + ' within about a minute.</p><p class="easy-line">Your design is kept.</p>',
      [['Close', function () { easyClose(); if (view === 'start') renderStart(); }, 'go']]);
  }

  function copyDesign(id) {
    const names = yourDesigns().map(function (entry) { return entry.name; });
    const here = loadDocuments().find(function (entry) { return entry && entry.id === id; });
    return (here && copyHereIsNewest(here) ? Promise.resolve(wordsToMaps(Schema.normalizeDocument(here))) : fetchDocument(id)).then(function (entry) {
      if (!entry) return;
      const copy = Schema.normalizeDocument(JSON.parse(JSON.stringify(entry)));
      copy.id = newId();
      copy.name = freshName((entry.name || 'No name').slice(0, 70) + ' copy', names);
      writeDocuments(loadDocuments().concat([copy]));
      renderStart();
      toast('Copied as “' + copy.name + '”.');
      if (cloud.canChange) return cloudSave(copy).then(function () { if (view === 'start') renderStart(); });
    });
  }

  function askDelete(id) {
    const entry = yourDesigns().find(function (item) { return item.id === id; });
    if (!entry) return;
    const on = tvsWith(id), site = onWebsite(id);
    const saved = !!cloud.docs[id];
    if (saved && !cloud.canChange) {
      easyWindow('You cannot delete this one', '<p>Only an Admin or a Manager of ' + escapeHTML(airportContext.iata) + ' can.</p>', [['Close', easyClose, 'go']]);
      return;
    }
    const goesBack = (site ? escapeHTML(siteName()) + ' shows it now. It goes back to its usual look. ' : '') +
      on.map(function (screen) { return escapeHTML(screen.name + ' shows it now and goes back to ' + normalWords(screen)) + '. '; }).join('');
    const draw = function (error) {
      easyWindow('Delete “' + (entry.name || 'No name') + '”?', '<p>' + goesBack + 'The design is gone for good.</p>' + errorLine(error),
        [['Keep it', easyClose], ['Delete', function () {
          easyBusy('Deleting…');
          removeDesign(id).then(function (problem) {
            if (problem) { draw(problem); return; }
            easyClose(); renderStart(); toast('Deleted.');
          });
        }, 'bad']]);
    };
    draw('');
  }

  // Off the airport, then out of this browser. Says what went wrong, or ''.
  // byItself: nobody asked for it, so the server does it only while the design
  // is still the one this page knows; a newer one is taken over from its answer.
  function removeDesign(id, byItself) {
    const iata = airportContext.iata, saved = cloud.docs[id];
    const gone = saved ? api('DELETE', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(id) + (byItself ? '?as=' + encodeURIComponent(saved.updatedAt) : '')) : Promise.resolve({ status: 200, data: {} });
    return gone.then(function (answer) {
      if (byItself && answer.status === 409 && answer.data.doc) { cloud.docs[id] = answer.data.doc; if (view === 'start') renderStart(); }
      if (answer.status !== 200 && answer.status !== 404) return plainRefusal(answer, 'It was not deleted');
      delete cloud.docs[id];
      delete createdHere[id];
      delete cloud.refused[id];
      // and it is the board of the airport on the website no more, as the server has it
      Object.keys(cloud.boardDesigns || {}).forEach(function (family) { if (cloud.boardDesigns[family] === id) delete cloud.boardDesigns[family]; });
      (cloud.screens || []).forEach(function (screen) { if (screen.design === id) Object.assign(screen, screen.before, { design: '', before: null }); });
      writeDocuments(loadDocuments().filter(function (item) { return item.id !== id; }));
      const published = readPublished();
      if (published[id]) {
        delete published[id];
        try { localStorage.setItem(publishedStorageKey(), JSON.stringify(published)); } catch (error) {}
      }
      if (documentModel.id === id) {
        // the one that was open last: nothing is open now, and nothing is kept of it
        clearTimeout(cloudTimer); cloudTimer = null;
        try { localStorage.removeItem(Schema.airportStorageKey(Schema.DRAFT_KEY, documentModel.airport)); } catch (error) {}
        documentModel = Schema.newDocument({ airport: airportContext, name: 'Flight list' });
        historyUndo = []; historyRedo = []; historySnapshot = documentSnapshot(); updateHistoryButtons();
      }
      return '';
    });
  }

  // The designs only in this browser, kept for the airport without a
  // question: what offerLocalOnce offers one by one. A design this browser
  // once sent and the airport no longer has was deleted there: it stays here
  // and is not brought back.
  function saveLocalQuietly() {
    if (!cloud.canChange) return Promise.resolve(0);
    const sent = syncedTimes(documentModel.airport);
    const waiting = loadDocuments().filter(function (entry) { return entry && entry.id && !cloud.docs[entry.id] && !sent[entry.id] && !nothingIn(entry); })
      .sort(function (a, b) { return (b.id === documentModel.id) - (a.id === documentModel.id); });   // the open one first
    if (!waiting.length) return Promise.resolve(0);
    return waiting.reduce(function (chain, entry) {
      return chain.then(function (count) {
        if (cloud.docs[entry.id]) return count + 1;
        const open = entry.id === documentModel.id;
        return cloudSave(open ? documentModel : wordsToMaps(Schema.normalizeDocument(entry))).then(function (ok) {
          if (!ok && !open) { cloud.error = ''; updateSaveState(); }
          if (view === 'start') renderStart();
          return count + (ok ? 1 : 0);
        });
      });
    }, Promise.resolve(0));
  }

  /* One window ------------------------------------------------------------ */

  function errorLine(text) { return text ? '<p class="easy-error" role="alert">' + escapeHTML(text) + '</p>' : ''; }

  // buttons: [label, what it does, 'go' | 'bad' | '', off]
  function easyWindow(title, body, buttons) {
    const box = $('#easyDialog');
    // the same window drawn again, with what is wrong, still has what was typed
    if (box.dataset.title !== title) typedHere = '';
    box.dataset.title = title;
    box.dataset.busy = '';
    $('#easyDialogBody').innerHTML = '<h2 id="easyDialogTitle" tabindex="-1">' + escapeHTML(title) + '</h2>' + body +
      (buttons && buttons.length ? '<div class="easy-foot">' + buttons.map(function (item, index) {
        return '<button type="button" class="easy-button' + (item[2] ? ' easy-' + item[2] : '') + '" data-foot="' + index + '"' + (item[3] ? ' disabled' : '') + '>' + escapeHTML(item[0]) + '</button>';
      }).join('') + '</div>' : '');
    (buttons || []).forEach(function (item, index) { $('#easyDialogBody [data-foot="' + index + '"]').addEventListener('click', item[1]); });
    if (!box.open) box.showModal();
    const first = $('#easyDialogBody [data-first]') || $('#easyDialogBody input:not([readonly]), #easyDialogBody textarea');
    (first || $('#easyDialogTitle')).focus({ preventScroll: true });
    $('#easyDialogBody').scrollTop = 0;
  }
  function easyClose() { if ($('#easyDialog').open) $('#easyDialog').close(); }
  // while the server works: the buttons wait, and Esc does not close the window
  function easyBusy(text) {
    $('#easyDialog').dataset.busy = 'yes';
    $$('#easyDialogBody button, #easyDialogBody input, #easyDialogBody select').forEach(function (node) { node.disabled = true; });
    const go = $('#easyDialogBody .easy-foot .easy-go, #easyDialogBody .easy-foot .easy-bad');
    if (go) go.textContent = text;
  }

  function plainRefusal(answer, what) {
    if (answer.status === 0) return what + ': the server did not answer. Check the internet, then try again.';
    if (answer.status === 401) return what + ': your sign-in has ended. Sign in again.';
    return what + ': ' + String(answer.data && answer.data.error || 'the server said no (' + answer.status + ')').replace(/\.+$/, '') + '.' + (answer.status >= 500 ? ' Try again.' : '');
  }

  // what the server said of a sign-in, in plain words; a wait is said as it is
  function signInProblem(error) {
    if (/connection/i.test(error || '')) return 'The server did not answer. Check the internet, then try again.';
    return /too many/i.test(error || '') ? error : 'That name and password do not match. Try again.';
  }

  // The one sign-in of the page: a real form, so the browser fills in the
  // name and password it keeps and offers to keep new ones.
  function signInWindow(title, lead, after, back) {
    easyWindow(title, '<p>' + escapeHTML(lead) + '</p><form id="easySignIn" method="post" action="#"><label class="easy-field"><span>Name</span><input id="easyUser" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>' +
      '<label class="easy-field"><span>Password</span><input id="easyPass" name="password" type="password" autocomplete="current-password" required></label>' +
      '<p class="easy-error" id="easySignInLine" role="alert"></p>' +
      '<div class="easy-foot"><button type="button" class="easy-button" id="easySignInBack">' + (back ? 'Back' : 'Cancel') + '</button><button type="submit" class="easy-button easy-go" id="easySignInGo">Sign in</button></div></form>');
    $('#easySignInBack').addEventListener('click', back || easyClose);
    $('#easySignIn').addEventListener('submit', function (event) {
      event.preventDefault();
      const line = $('#easySignInLine'), go = $('#easySignInGo');
      if (!Sign) { line.textContent = 'The sign-in did not load. Reload the page, then try again.'; return; }
      go.disabled = true; go.textContent = 'Signing in…'; line.textContent = '';
      Sign.login($('#easyUser').value.trim(), $('#easyPass').value).then(function (result) {
        if (!result || !result.success) {
          go.disabled = false; go.textContent = 'Sign in';
          line.textContent = signInProblem(result && result.error);
          return;
        }
        // the designs kept here go to the airport as they are, no question asked
        return refreshCloud().then(after);
      });
    });
  }

  /* Words and their languages -------------------------------------------- */

  // the ready messages: the ones the settings page offers (TICKER_MESSAGES)
  // and two of the boards' own, all in nine languages in board-strings.js
  const READY_MESSAGES = ['tickerPickWelcome', 'tickerPickWinter', 'tickerPickDeicing', 'tickerPickDelays', 'tickerPickSecurity', 'tickerPickBelongings', 'tickerPickPatience', 'tickerPickJourney', 'greetBoard', 'checkinOpens'];
  // the city in French where French has its own name for it, as the boards
  // write it (CITY_FR in fids-core.js); the rest are written as they are
  const CITY_IN_FRENCH = { DTW: 'DÉTROIT', EDI: 'ÉDIMBOURG', LHR: 'LONDRES', MSY: 'LA NOUVELLE-ORLÉANS', PHL: 'PHILADELPHIE', YQB: 'QUÉBEC' };

  // a ready message as a map of the nine languages, or null when one of them
  // is missing (or the welcome, where the city has no name in the table)
  function readyWords(key, iata, strings, cities) {
    const map = {};
    const whole = NINE.every(function (lang) {
      const city = lang === 'fr' && CITY_IN_FRENCH[iata] || cities && cities[iata] || '';
      const words = strings.bs(key, lang);
      if (!words || /\{CITY\}/.test(words) && !city) return false;
      map[lang] = strings.fill(words, { CITY: city }, true);
      return !/\{/.test(map[lang]);
    });
    return whole ? map : null;
  }

  function readyList(keys) {
    return (keys || READY_MESSAGES).map(function (key) { return readyWords(key, airportContext.iata, window.BoardStrings, window.FIDS_SHARED_CITY); }).filter(Boolean);
  }

  function isReady(value) {
    return !!value && typeof value === 'object' && readyList(READY_MESSAGES.concat(['appArr', 'appDep'])).some(function (map) { return NINE.every(function (lang) { return map[lang] === value[lang]; }); });
  }

  // the languages of its screen that a word still lacks: not there, or left as
  // the English in a language with its own script
  function languagesLeft(value, doc) {
    const have = value && typeof value === 'object' ? value : {};
    const english = /\p{Ll}{3,}/u.test(String(have.en || '').replace(/\{[a-z.]+\}/gi, ''));
    return Render.languagesOf(doc || documentModel).filter(function (lang) {
      return !have[lang] || english && ['ja', 'zh', 'ar'].indexOf(lang) !== -1 && have[lang] === have.en;
    });
  }
  // English, or English and French, or English, French and Spanish
  function languageNames(codes) {
    const names = codes.map(function (code) { return languageOf(code).label; });
    return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }
  // one short line: which languages of this screen the words still lack
  function wordsLine(value) {
    const left = languagesLeft(value);
    if (!NINE.some(function (code) { return wordIn(value, code); })) return 'No words yet.';
    return left.length ? 'This screen still needs ' + languageNames(left) + '.' : 'In every language of this screen.';
  }

  // the language the words are typed in: one that the screen shows
  function mainLanguage() {
    if (onBoard() && boardEditor) return boardEditor.mainLanguage();
    const shown = Render.languagesOf(documentModel), own = documentModel.languages.primary;
    return shown.indexOf(own) !== -1 ? own : shown[0];
  }
  function languageOf(code) { return Schema.LANGUAGES.find(function (item) { return item.code === code; }) || { label: code, direction: 'ltr' }; }

  // What typing makes of a word. Typed over a ready message, the other eight
  // languages would still say the old sentence: they go. Emptied, the word
  // goes whole, and the part shows its own again.
  function typedWords(value, lang, text, ready) {
    const typed = String(text || '').trim();
    if (!typed) return '';
    const map = {};
    if (value && typeof value === 'object' && !ready) NINE.forEach(function (code) { if (value[code]) map[code] = value[code]; });
    map[lang] = typed;
    return map;
  }

  // Departures or arrivals: the title of the top bar says which, so a list of
  // arrivals is not called Departures. A title somebody typed is left alone.
  function setDirection(module, value) {
    commitProp(module, 'direction', value);
    const same = documentModel.modules.every(function (other) { return other.type !== 'flight-table' || other.enabled === false || (other.props.direction === 'arrivals' ? 'arrivals' : 'departures') === value; });
    const bar = documentModel.modules.find(function (other) { return other.type === 'airport-header'; });
    if (!same || !bar || bar.props.title && !isReady(bar.props.title)) return;
    if (value === 'arrivals') bar.props.title = readyWords('appArr', airportContext.iata, window.BoardStrings, {}); else delete bar.props.title;
  }

  function languageLine(module, key) {
    const value = module.props[key];
    if (!value) {
      if (module.type === 'queue-guidance') return 'Empty: a TV leaves this part out.';
      // as passengerMessageContent (studio-render.js) draws it
      if (module.type === 'passenger-message' && key === 'body') return module.props.title ? 'Empty: only the message shows.' : 'Empty: only Welcome shows.';
      if (module.type === 'passenger-message') return module.props.body ? 'Empty: only the words below show.' : 'Empty: it says Welcome, in all 9 languages.';
      return module.type === 'text' ? 'No words yet.' : module.type === 'advertisement' && key === 'body' ? 'Empty.' : key === 'brandName' ? 'Empty: the name of the airport.' : 'Empty: the usual words, in all 9 languages.';
    }
    return wordsLine(value);
  }

  function wordControl(module, key) {
    const value = module.props[key];
    const lang = mainLanguage();
    const left = value ? languagesLeft(value).length : 0;
    const label = PART_LABELS[module.type] && PART_LABELS[module.type][key] || WORD_LABELS[key] || 'Words';
    return '<div class="easy-field"><label for="easyWord-' + key + '">' + label + (lang === 'en' ? '' : ' (' + escapeHTML(languageOf(lang).label) + ')') + '</label>' +
      '<textarea id="easyWord-' + key + '" data-easy-word="' + key + '" rows="2" maxlength="400" placeholder="Type your own words" lang="' + lang + '" dir="' + languageOf(lang).direction + '">' + escapeHTML(wordIn(value, lang)) + '</textarea>' +
      '<p class="easy-langs' + (left ? ' is-short' : '') + '" data-langs="' + key + '">' + languageLine(module, key) + '</p>' +
      // a ready message is a message: not the name of the airport, not a title
      '<div class="easy-row">' + (key === 'brandName' || key === 'counters' || module.type === 'airport-header' ? '' : '<button type="button" class="easy-button" data-easy-ready="' + key + '">Pick a ready message</button>') +
      '<button type="button" class="easy-button" data-easy-nine="' + key + '"' + (value ? '' : ' hidden') + '>Other languages</button></div></div>';
  }

  // the list of ready messages, in this window; done(map) or back
  // (most: the letters its place takes, on the strip of a real board)
  function pickReady(done, back, most) {
    const every = readyList();
    const list = most ? every.filter(function (map) { return Boards.longest(map) <= most; }) : every;
    easyWindow('Pick a ready message', '<p>Each one is ready in all nine languages.' + (list.length < every.length ? ' Make the words wider to see the longer ones.' : '') + '</p><div class="easy-list">' + list.map(function (map, index) {
      return '<button type="button" class="easy-choice" data-ready="' + index + '"><strong>' + escapeHTML(map.en) + '</strong><small lang="fr">' + escapeHTML(map.fr) + '</small></button>';
    }).join('') + '</div>', [['Back', back]]);
    $$('#easyDialogBody [data-ready]').forEach(function (button) { button.addEventListener('click', function () { done(Object.assign({}, list[Number(button.dataset.ready)])); }); });
  }

  // a field for each of these languages, one under the other, then the ones
  // nobody has to fill in (more); put(map or '') keeps them as typed. Another
  // sentence typed over a ready message in the main language empties the other
  // fields too, as in the panel: they would go on saying the old one.
  function wordFields(codes, value, put, most, more) {
    const now = value && typeof value === 'object' ? Object.assign({}, value) : {};
    let ready = isReady(value);
    const list = function (some) {
      return '<div class="easy-nine">' + some.map(function (code) {
        const language = languageOf(code);
        return '<label class="easy-field"><span>' + escapeHTML(language.label) + '</span><textarea data-nine="' + code + '" rows="2" maxlength="' + (most || 400) + '" lang="' + code + '" dir="' + language.direction + '">' + escapeHTML(wordIn(value, code)) + '</textarea></label>';
      }).join('') + '</div>';
    };
    return {
      html: list(codes) + (more && more.length ? '<h3>Only if you like</h3><p>This screen does not show these languages now.</p>' + list(more) : ''),
      bind: function () {
        $$('#easyDialogBody [data-nine]').forEach(function (field) {
          field.addEventListener('input', function () {
            const typed = field.value.trim();
            if (ready && field.dataset.nine === mainLanguage()) {
              ready = false;
              NINE.forEach(function (code) { delete now[code]; });
              $$('#easyDialogBody [data-nine]').forEach(function (other) { if (other !== field) other.value = ''; });
            }
            if (typed) now[field.dataset.nine] = typed; else delete now[field.dataset.nine];
            put(Object.keys(now).length ? Object.assign({}, now) : '');
          });
        });
      }
    };
  }

  // the same words in the languages of the screen, then in all the others
  function languagesWindow(value, put, done, most) {
    const shown = Render.languagesOf(documentModel);
    const fields = wordFields(shown, value, put, most, NINE.filter(function (code) { return shown.indexOf(code) === -1; }));
    easyWindow('The same words in other languages', '<p>Type them, or ask someone who speaks the language. Nothing is translated for you.</p>' + fields.html, [['Done', function () { easyClose(); done(); }, 'go']]);
    fields.bind();
  }

  /* The simple panel ------------------------------------------------------ */

  let keepTimer = null;
  function keepSoon() { clearTimeout(keepTimer); keepTimer = setTimeout(function () { saveDraft(); }, 500); }
  // what was typed and still waits its moment, now
  function keepNow() { if (!keepTimer) return false; saveDraft(); return true; }

  // the canvas as big as its place is (under 1000 px it is as wide as the page)
  function simpleWidth() {
    const area = $('.canvas-area');
    const wide = window.matchMedia('(min-width:1000px)').matches;
    const ratio = documentModel.canvas.width / documentModel.canvas.height;
    // its padding, and the line under the picture
    if (!wide) return Math.max(240, area.clientWidth - 24);
    return Math.max(240, Math.floor(Math.min(area.clientWidth - 40, (area.clientHeight - 74) * ratio)));
  }

  function swatches(name, now) {
    const colour = /^#[0-9a-f]{6}$/i.test(now || '') ? now.toLowerCase() : '';
    return '<div class="easy-swatches" role="group">' + COLOURS.map(function (item) {
      return '<button type="button" class="easy-swatch" data-swatch="' + name + '" data-colour="' + item[0] + '" style="background:' + item[0] + '" title="' + item[1] + '" aria-label="' + item[1] + '" aria-pressed="' + (item[0] === colour) + '"></button>';
    }).join('') + '<label class="easy-swatch easy-any" title="Any colour"><input type="color" data-any-colour="' + name + '" aria-label="Any colour" value="' + escapeHTML(colour || '#ffffff') + '"></label></div>';
  }

  function choiceRow(name, items, now) {
    return '<div class="easy-choices" role="group">' + items.map(function (item) {
      return '<button type="button" data-choice="' + name + '" data-value="' + item[0] + '" aria-pressed="' + (item[0] === now) + '">' + item[1] + '</button>';
    }).join('') + '</div>';
  }

  function nearestSize(sizes, value) {
    return Object.keys(sizes).reduce(function (best, key) { return Math.abs(sizes[key] - value) < Math.abs(sizes[best] - value) ? key : best; }, 'medium');
  }
  function sizeNow(module) {
    const sizes = WORD_SIZES[module.type];
    return sizes ? nearestSize(sizes, Number(module.props.size) || (module.type === 'clock' ? 3.2 : 2)) : nearestSize(BOX_SIZES, module.layout.w);
  }

  // Small, Medium or Large, round the same middle: words take a type size and
  // room enough for it; a picture or a box keeps its shape.
  function sizedLayout(type, layout, size, ratio) {
    const sizes = WORD_SIZES[type];
    let w, h;
    if (sizes) {
      w = Math.max(layout.w, { small: 24, medium: 38, large: 56 }[size]);
      h = Math.max(layout.h, sizes[size] * ratio * (type === 'clock' ? 1.9 : 2.6));
    } else {
      w = BOX_SIZES[size];
      h = layout.h * w / layout.w;
      if (h > 90) { w = w * 90 / h; h = 90; }
    }
    return { x: layout.x + (layout.w - w) / 2, y: layout.y + (layout.h - h) / 2, w: w, h: h };
  }

  // From and To as they can be: 1 to 99, in order, 12 counters at most
  function counterRange(from, to) {
    const tidy = function (value, other) { const number = Math.round(Number(value)); return Number.isFinite(number) && number > 0 ? Math.min(99, number) : other; };
    const first = tidy(from, 1);
    const last = Math.max(first, tidy(to, first));
    return { from: first, to: Math.min(last, first + COUNTERS_MOST - 1), cut: last - first >= COUNTERS_MOST };
  }
  function countersOf(props) {
    if (props.counterFrom || props.counterTo) return counterRange(props.counterFrom || 1, props.counterTo || props.counterFrom);
    return counterRange(1, Number(props.counters) || 4);
  }

  // From, To, and the counters to tap: open or closed. In both views.
  function counterControls(props) {
    const said = Render.countersChosen(props);
    const range = said ? countersOf(props) : { from: '', to: '' };
    const closed = Array.isArray(props.closedCounters) ? props.closedCounters.map(Number) : [];
    const chips = [];
    for (let number = range.from; said && number <= range.to; number += 1) {
      const shut = closed.indexOf(number) !== -1;
      chips.push('<button type="button" data-counter="' + number + '" aria-pressed="' + shut + '"><b>' + number + '</b><small>' + (shut ? 'Closed' : 'Open') + '</small></button>');
    }
    return '<div class="easy-two"><label class="easy-field"><span>From counter</span><input type="number" min="1" max="99" inputmode="numeric" data-counter-from value="' + range.from + '"></label><label class="easy-field"><span>To counter</span><input type="number" min="1" max="99" inputmode="numeric" data-counter-to value="' + range.to + '"></label></div>' +
      (said ? '<h3>Tap a counter to close it</h3><div class="easy-counters">' + chips.join('') + '</div>' : '<p class="easy-line easy-under">Empty: the TV shows no counters.</p>');
  }
  function bindCounters(box, module, shown) {
    const now = function () { return (effectiveModuleById(module.id) || module).props; };
    const keep = function (range, closed) {
      commitProp(module, 'counterFrom', range.from); commitProp(module, 'counterTo', range.to); commitProp(module, 'counters', null);
      // none closed in a state whose design has some closed is said ([])
      commitProp(module, 'closedCounters', closed.length ? closed : overrideTargetScene() && (module.props.closedCounters || []).length ? [] : null);
    };
    const shut = function () { return (now().closedCounters || []).map(Number); };
    $$('[data-counter-from], [data-counter-to]', box).forEach(function (input) {
      input.addEventListener('change', function () {
        const range = counterRange($('[data-counter-from]', box).value, $('[data-counter-to]', box).value);
        keep(range, shut().filter(function (number) { return number >= range.from && number <= range.to; }));
        // drawn again once the hand is in the next field, and the hand stays there
        setTimeout(function () {
          const at = document.activeElement && box.contains(document.activeElement) ? ['[data-counter-from]', '[data-counter-to]'].find(function (name) { return document.activeElement.matches(name); }) : '';
          shown(range.cut ? 'One screen shows 12 counters at most.' : '');
          const again = at && $(at, box);
          if (again) { again.focus(); again.select(); }
        }, 0);
      });
    });
    $$('[data-counter]', box).forEach(function (button) {
      button.addEventListener('click', function () {
        const number = Number(button.dataset.counter);
        const closed = shut();
        keep(countersOf(now()), (closed.indexOf(number) === -1 ? closed.concat([number]) : closed.filter(function (item) { return item !== number; })).sort(function (a, b) { return a - b; }));
        shown();
        const again = $('[data-counter="' + number + '"]', box);
        if (again) again.focus();
      });
    });
  }

  // The airlines to pick from: every airline of the boards' table that carries
  // passengers, by name, each name once. From the table alone: the Studio asks
  // for no flights.
  // A NAME WITH MORE THAN ONE CODE (the airline, and those that fly for it)
  // keeps the code that most of the example flights carry, `seen` (the codes
  // of all of them); a name none of them has keeps its main code. The flights
  // of the screen are found by the name (rowsOfAirline, studio-render.js), so
  // the code decides the art alone.
  const MAIN_CODES = ['DY', 'HV', 'AK', 'H2'];
  function airlineChoices(names, off, seen) {
    const flights = {}, best = {};
    (seen || []).forEach(function (code) { flights[code] = (flights[code] || 0) + 1; });
    const weight = function (code) { return flights[code] || (MAIN_CODES.indexOf(code) !== -1 ? 0.5 : 0); };
    Object.keys(names || {}).filter(function (code) { return /^[A-Z0-9]{2}$/.test(code) && !!names[code] && (off || []).indexOf(code) === -1; }).forEach(function (code) {
      const name = String(names[code]).trim(), key = name.toLowerCase();
      if (!best[key] || weight(code) > weight(best[key].code)) best[key] = { code: code, name: name };
    });
    return Object.keys(best).map(function (key) { return best[key]; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'en') || (a.code < b.code ? -1 : 1); });
  }

  // The codes on the example flights: of one airport (none where the table does
  // not know it), or of all of them.
  function airlinesOf(iata) {
    const Examples = window.OrionStudioExamples;
    return (!Examples ? [] : iata ? [iata] : Examples.airports()).reduce(function (list, one) {
      const table = Examples.of(one);
      return table.known ? list.concat(table.dep, table.arr) : list;
    }, []).map(function (flight) { return flight.airline; });
  }
  // the name an airline has on the boards, in small letters: of its code, or as
  // an older design holds it
  function airlineKey(value) { return String((window.FIDS_SHARED_AIRLINE || {})[value] || value || '').trim().toLowerCase(); }
  // One line where the flights of this airport are known, and none is of it.
  function noFlightsLine(value) {
    const here = airlinesOf(documentModel.airport.iata).map(airlineKey);
    return value && value !== '?' && here.length && here.indexOf(airlineKey(value)) === -1 ? 'We know no flight of this airline at ' + documentModel.airport.iata + '.' : '';
  }

  // Null: nobody said yet, so the first line of the list is a question. The few
  // that fly here stand first in a list of hundreds.
  function airlineOptions(now) {
    const choices = airlineChoices(window.FIDS_SHARED_AIRLINE || {}, window.FIDS_SHARED_OFF_BOARD, airlinesOf(''));
    // a design may hold another code of the same name
    const picked = now && choices.find(function (item) { return item.name.toLowerCase() === airlineKey(now); });
    const here = airlinesOf(documentModel.airport.iata).map(airlineKey), near = choices.filter(function (item) { return here.indexOf(item.name.toLowerCase()) !== -1; });
    const lines = function (list) { return list.map(function (item) { return '<option value="' + escapeHTML(item.code) + '"' + (item === picked ? ' selected' : '') + '>' + escapeHTML(item.name) + ' (' + escapeHTML(item.code) + ')</option>'; }).join(''); };
    const group = function (title, list) { return '<optgroup label="' + escapeHTML(title) + '">' + lines(list) + '</optgroup>'; };
    return (now === null ? '<option value="?" selected disabled>Pick one</option>' : '') + '<option value="">All airlines</option>' + (picked || !now ? '' : '<option value="' + escapeHTML(now) + '" selected>' + escapeHTML((window.FIDS_SHARED_AIRLINE || {})[now] || now) + '</option>') +
      (near.length ? group('At ' + documentModel.airport.iata, near) + group('Every other airline', choices.filter(function (item) { return near.indexOf(item) === -1; })) : lines(choices));
  }

  // one airline for the whole check-in screen: its name and its flights
  function airlineNow() {
    const part = documentModel.modules.find(function (module) { return (module.type === 'airline-brand' || module.type === 'flight-assignment') && module.props.airline; });
    return part ? String(part.props.airline) : '';
  }
  function setAirline(code) {
    documentModel.modules.forEach(function (module) {
      if (module.type === 'airline-brand' || module.type === 'flight-assignment') commitProp(module, 'airline', code || null);
    });
    sayAllAirlines(documentModel.id, !code);
  }
  // "All airlines" is an answer too, and leaves nothing in the design: this
  // browser keeps that it was given, so a TV does not ask for it again.
  function allAirlinesSaid() { try { const list = JSON.parse(localStorage.getItem(ALL_AIRLINES_KEY) || '[]'); return Array.isArray(list) ? list : []; } catch (error) { return []; } }
  function sayAllAirlines(id, yes) {
    const list = allAirlinesSaid().filter(function (item) { return item !== id; });
    try { localStorage.setItem(ALL_AIRLINES_KEY, JSON.stringify((yes ? [id] : []).concat(list).slice(0, 200))); } catch (error) {}
  }

  /* A check-in screen ------------------------------------------------------ */

  // ITS TWO LANGUAGES, as its TV shows them (languageTurns, studio-player.js):
  // the ones picked here, else those of the airport; French first in Quebec.
  function checkinPair(doc) {
    const Strings = window.BoardStrings, iata = doc.airport.iata, own = doc.languages.enabled;
    return Strings.pairLangs(own.length < NINE.length ? own : airportLangs(iata), iata);
  }
  function airportLangs(iata) { return window.BoardStrings.resolveLangs({ iata: iata, configured: Render.airportRecord(iata).langs }).langs; }
  // The same two as the airport has are no choice: the screen follows the
  // airport again.
  function setCheckinPair(first, second) {
    const list = first ? [first].concat(second && second !== first ? [second] : []) : [];
    const usual = window.BoardStrings.pairLangs(airportLangs(documentModel.airport.iata), documentModel.airport.iata);
    const own = list.length && list.join() !== usual.join();
    documentModel.languages.enabled = own ? list : NINE.slice();
    documentModel.languages.primary = previewLanguage = own ? list[0] : 'en';
  }
  function pairControls() {
    const now = checkinPair(documentModel), enabled = documentModel.languages.enabled;
    const french = window.BoardStrings.isFrFirst(documentModel.airport.iata) && now[0] === 'fr';
    const more = enabled.length < NINE.length ? enabled.filter(function (code) { return now.indexOf(code) === -1; }) : [];
    const list = function (at, value) {
      return '<select data-pair="' + at + '"' + (at === 0 && french ? ' disabled' : '') + '>' + (at ? '<option value="">No second language</option>' : '') + NINE.map(function (code) {
        return '<option value="' + code + '"' + (code === value ? ' selected' : '') + '>' + escapeHTML(languageOf(code).label) + '</option>';
      }).join('') + '</select>';
    };
    return '<h3>Languages</h3><label class="easy-field"><span>First language</span>' + list(0, now[0]) + '</label>' + (french ? '<p class="easy-line easy-under">In Quebec, French comes first.</p>' : '') +
      '<label class="easy-field"><span>Second language</span>' + list(1, now[1] || '') + '</label>' +
      (more.length ? '<p class="easy-line easy-under">Takes turns with ' + more.map(function (code) { return escapeHTML(languageOf(code).label); }).join(', ') + '.</p>' : '') +
      (enabled.length < NINE.length ? '<div class="easy-row"><button type="button" class="easy-button" data-easy="usual-pair">Back to the usual</button></div>' : '');
  }
  function pickPair(at, code) {
    const now = checkinPair(documentModel);
    if (at === 0) setCheckinPair(code, now[1] === code ? now[0] : now[1]);
    else if (code && code === now[0] && !window.BoardStrings.isFrFirst(documentModel.airport.iata)) setCheckinPair(now[1] || now[0], now[0]);
    else setCheckinPair(now[0], code);
  }

  // which counters, in a few words; '' when nobody said
  function countersSaid(props) {
    if (!Render.countersChosen(props)) return '';
    const range = countersOf(props);
    const closed = (props.closedCounters || []).map(Number).filter(function (number) { return number >= range.from && number <= range.to; });
    return (range.to > range.from ? range.from + ' to ' + range.to : String(range.from)) + (closed.length ? ', ' + closed.join(' and ') + ' closed' : '');
  }
  // what makes it the screen of these counters, first on the panel
  function checkinList() {
    const there = function (types) { return documentModel.modules.find(function (module) { return module.enabled !== false && types.indexOf(module.type) !== -1; }); };
    const airline = there(['airline-brand']) || there(['flight-assignment']), desks = there(['counter-status']), now = airlineNow();
    const name = now ? (window.FIDS_SHARED_AIRLINE || {})[now] || now : 'All airlines';
    const row = function (module, label, says) { return module ? '<button type="button" data-part="' + escapeHTML(module.id) + '"><strong>' + label + '</strong><span>' + escapeHTML(says) + '</span></button>' : ''; };
    const rows = row(airline, 'Airline', name) + row(desks, 'Counters', desks ? countersSaid(desks.props) || 'Which ones?' : '');
    return rows ? '<div class="board-list easy-parts">' + rows + '</div>' : '';
  }

  // Of these two a screen has one, in its place: copied, hidden or put behind
  // another they make no screen. More tools still does all of it.
  const STAYS_PUT = ['airline-brand', 'counter-status'];

  // what is not on the picture: the hidden parts, and the deleted parts of its kind
  function hiddenParts() {
    const off = documentModel.modules.filter(function (module) { return module.enabled === false; }).map(function (module) { return { id: module.id, name: PLAIN_NAMES[module.type] || module.type }; });
    const gone = (Schema.MODULE_REGISTRY[documentModel.family] || []).filter(function (part) { return !documentModel.modules.some(function (module) { return module.type === part.type; }); })
      .map(function (part) { return { type: part.type, name: PLAIN_NAMES[part.type] || part.label }; });
    return off.concat(gone);
  }

  function partControls(module) {
    const type = module.type;
    const props = module.props;
    let html = '';
    if (type === 'flight-table') html += '<h3>Shows</h3>' + choiceRow('direction', [['departures', 'Departures'], ['arrivals', 'Arrivals']], props.direction === 'arrivals' ? 'arrivals' : 'departures');
    if (type === 'flight-table' || type === 'claim-table') html += '<h3>Flights at a time</h3><div class="easy-count"><button type="button" data-rows="-1" aria-label="Fewer">−</button><output>' + (Number(props.maxRows) || 5) + '</output><button type="button" data-rows="1" aria-label="More">＋</button></div>';
    if (type === 'gate-flight') html += '<p class="easy-line">Shows the next flight at the gate of the TV.</p>';
    if (type === 'belt-hero') html += '<p class="easy-line">Shows the next flight with bags, and its belt.</p>';
    if (type === 'destination-weather') html += '<p class="easy-line">Shows the weather where the next flight goes.</p>';
    if (type === 'airline-brand' || type === 'flight-assignment') {
      html += '<div class="easy-field"><label for="easyAirline">' + (type === 'airline-brand' ? 'Which airline?' : 'Flights of which airline?') + '</label><select id="easyAirline" data-airline>' + airlineOptions(airlineNow()) + '</select><p class="easy-line easy-under" data-no-flights>' + escapeHTML(noFlightsLine(airlineNow())) + '</p></div>';
    }
    if (type === 'counter-status') html += counterControls(props);
    (Render.WORD_PROPS[type] || []).forEach(function (key) {
      // the counters have their own control: these words only where a design has them
      if (type === 'airline-brand' && key === 'counters' && !props.counters) return;
      html += wordControl(module, key);
    });
    if (type === 'advertisement') {
      const pictures = Render.adPictures(props);
      html += '<h3>Pictures</h3>' + (pictures.length ? '<div class="easy-pictures">' + pictures.map(function (src, index) {
        return '<button type="button" data-ad-out="' + index + '" title="Take it out" aria-label="Take picture ' + (index + 1) + ' out"><img src="' + escapeHTML(src) + '" alt=""><i>×</i></button>';
      }).join('') + '</div>' : '') + '<div class="easy-row"><button type="button" class="easy-button" data-easy="ad-picture"' + (pictures.length >= 8 ? ' disabled' : '') + '>Add a picture</button></div>';
    }
    if (type === 'image') html += '<div class="easy-row"><button type="button" class="easy-button" data-easy="picture">Choose another picture</button></div>';
    if (type === 'airport-header') html += logoControl();
    // a clock on a check-in screen is as big as its place, in the ink of the other cards
    const card = type === 'clock' && documentModel.family === 'checkin';
    if (type === 'text' || type === 'clock') html += '<h3>Colour</h3>' + swatches('color', props.color || (card ? '' : '#ffffff'));
    if (type === 'box') html += '<h3>Colour</h3>' + swatches('fill', props.fill || '#f9c20b');
    if (['text', 'clock', 'box', 'image'].indexOf(type) !== -1 && !card) {
      html += '<h3>Size</h3>' + choiceRow('size', SIZES, sizeNow(module));
    }
    if (documentModel.modules.length > 1 && STAYS_PUT.indexOf(type) === -1) {
      html += '<h3>Where things overlap</h3><div class="easy-row"><button type="button" class="easy-button" data-easy="front">Put in front</button><button type="button" class="easy-button" data-easy="behind">Put behind</button></div>';
    }
    return html;
  }

  function logoControl() {
    const logo = documentModel.brand && documentModel.brand.logo;
    return '<h3>Airport logo</h3><div class="easy-row"><button type="button" class="easy-button" data-easy="logo">' + (logo ? 'Change the logo' : 'Choose a logo') + '</button>' +
      (logo ? '<button type="button" class="easy-button" data-easy="no-logo">Take it off</button>' : '') + '</div>';
  }

  function renderEasyPanel(always) {
    const box = $('#easyPanel');
    if (view !== 'simple' || !box) return;
    if (onBoard()) { boardEditor.panel(always); return; }
    const module = selectedModule();
    const key = module ? module.id : '';
    // someone is typing in it: what they type is on the picture already
    if (!always && box.dataset.module === key && box.contains(document.activeElement) && isField(document.activeElement)) return;
    // drawn again, the number being changed keeps the hand
    const hand = box.dataset.module === key && box.contains(document.activeElement) ? ['[data-counter-from]', '[data-counter-to]'].find(function (name) { return document.activeElement.matches(name); }) : '';
    box.dataset.module = key;
    const canvas = documentModel.canvas;
    box.dataset.pair = !module && documentModel.family === 'checkin' ? checkinPair(documentModel).join() : '';
    const hidden = module ? [] : hiddenParts();
    box.innerHTML = '<div class="easy-panel-main">' + (module
      ? '<button type="button" class="easy-link board-up" data-easy="up">← All parts</button><h2>' + escapeHTML(PLAIN_NAMES[module.type] || moduleDefinition(module).label) + '</h2>' + partControls(module) +
        '<div class="easy-row easy-part-foot">' + (STAYS_PUT.indexOf(module.type) === -1 ? '<button type="button" class="easy-button" data-easy="copy">Copy</button><button type="button" class="easy-button" data-easy="hide">Hide</button>' : '') + '<button type="button" class="easy-button easy-bad" data-easy="delete">Delete</button></div>'
      : '<p class="easy-lead">Click anything on the picture to change it.</p>' +
        (documentModel.family === 'checkin' ? checkinList() + pairControls() : '') +
        '<h3>Add</h3><div class="easy-add">' + [['text', 'Words'], ['image', 'Picture'], ['clock', 'Clock'], ['box', 'Colour box']].map(function (item) {
          return '<button type="button" class="easy-button" data-easy-add="' + item[0] + '">' + item[1] + '</button>';
        }).join('') + '</div>' +
        (hidden.length ? '<h3>Not on the picture</h3><div class="easy-hidden">' + hidden.map(function (part, index) { return '<div><span>' + escapeHTML(part.name) + '</span><button type="button" class="easy-link" data-show-part="' + index + '">Show</button></div>'; }).join('') + '</div>' : '') +
        '<h3>Background</h3>' + swatches('background', canvas.background) + '<div class="easy-row"><button type="button" class="easy-button" data-easy="back-picture">' + (canvas.backgroundImage ? 'Change the picture' : 'Choose a picture') + '</button>' +
        (canvas.backgroundImage || canvas.background ? '<button type="button" class="easy-button" data-easy="no-back">Take it off</button>' : '') + '</div>' +
        (documentModel.modules.some(function (item) { return item.type === 'airport-header'; }) ? logoControl() : '')) +
      '</div><div class="easy-panel-foot"><button type="button" class="easy-link" data-easy="more">More tools</button></div>';
    bindEasyPanel(module, hidden);
    const held = hand && $(hand, box);
    if (held) { held.focus(); held.select(); }
  }

  function bindEasyPanel(module, hidden) {
    const box = $('#easyPanel');
    const on = function (selector, what, run) { $$(selector, box).forEach(function (node) { node.addEventListener(what, function () { run(node); }); }); };
    const shown = function (message) { renderCanvas(); renderEasyPanel(true); saveDraft(message); };
    const again = function (selector) { const node = $(selector, box); if (node) node.focus(); };
    on('[data-easy-word]', 'input', function (field) {
      const key = field.dataset.easyWord;
      const value = module.props[key];
      commitProp(module, key, typedWords(value, mainLanguage(), field.value, isReady(value)));
      renderCanvas();
      // every line: what an empty one shows can depend on the other
      $$('[data-langs]', box).forEach(function (line) {
        const word = line.dataset.langs;
        line.textContent = languageLine(module, word);
        line.classList.toggle('is-short', !!module.props[word] && languagesLeft(module.props[word]).length > 0);
      });
      $('[data-easy-nine="' + key + '"]', box).hidden = !module.props[key];
      keepSoon();
    });
    on('[data-easy-word]', 'change', function () { saveDraft(); });
    on('[data-easy-ready]', 'click', function (button) {
      pickReady(function (map) { commitProp(module, button.dataset.easyReady, map); easyClose(); shown(); }, easyClose);
    });
    on('[data-easy-nine]', 'click', function (button) {
      const key = button.dataset.easyNine;
      languagesWindow(module.props[key], function (map) { commitProp(module, key, map); renderCanvas(); keepSoon(); }, function () { saveDraft(); renderEasyPanel(true); });
    });
    const colour = function (name, value) {
      if (name === 'background') documentModel.canvas.background = value; else commitProp(module, name, value);
    };
    on('[data-swatch]', 'click', function (button) { colour(button.dataset.swatch, button.dataset.colour); shown(); again('[data-colour="' + button.dataset.colour + '"]'); });
    on('[data-any-colour]', 'input', function (input) { colour(input.dataset.anyColour, input.value); renderCanvas(); });
    on('[data-any-colour]', 'change', function (input) { colour(input.dataset.anyColour, input.value); shown(); });
    on('[data-choice]', 'click', function (button) {
      const value = button.dataset.value;
      if (button.dataset.choice === 'direction') setDirection(module, value);
      else {
        const sizes = WORD_SIZES[module.type];
        if (sizes) commitProp(module, 'size', sizes[value]);
        commitLayout(module, clampLayout(sizedLayout(module.type, module.layout, value, documentModel.canvas.width / documentModel.canvas.height), moduleKeepsSafe(module)));
      }
      shown(); again('[data-choice][data-value="' + value + '"]');
    });
    on('[data-rows]', 'click', function (button) {
      commitProp(module, 'maxRows', Math.min(12, Math.max(3, (Number(module.props.maxRows) || 5) + Number(button.dataset.rows))));
      shown(); again('[data-rows="' + button.dataset.rows + '"]');
    });
    on('[data-airline]', 'change', function (select) { setAirline(select.value); $('[data-no-flights]', box).textContent = noFlightsLine(select.value); renderCanvas(); saveDraft(); });
    if (module) bindCounters(box, module, shown);
    on('[data-ad-out]', 'click', function (button) {
      const pictures = Render.adPictures(module.props);
      pictures.splice(Number(button.dataset.adOut), 1);
      commitProp(module, 'images', pictures.length ? pictures : null);
      shown();
    });
    on('[data-easy-add]', 'click', function (button) { easyAdd(button.dataset.easyAdd); });
    on('[data-show-part]', 'click', function (button) {
      const part = hidden[Number(button.dataset.showPart)];
      const back = part.id ? moduleById(part.id) : Schema.normalizeModule({ type: part.type, order: topOrder(), layout: Schema.moduleLayoutDefaults(documentModel.family, part.type) }, documentModel.family, documentModel.modules.length);
      // its place was given away since: it gets a new one, not a place over another part
      const taken = makesRoom() && onPicture(documentModel.modules).some(function (module) { return module !== back && boxesMeet(module.layout, back.layout); });
      const room = taken ? checkinRoom(documentModel.modules, back.type) : null;
      if (taken && !room && roomGivers(documentModel.modules).length) { toast(NO_ROOM); return; }
      if (room) { moveAll(room.moves); back.layout = room.layout; }
      if (part.id) back.enabled = true; else documentModel.modules.push(back);
      selectedModuleId = back.id;
      shown();
    });
    on('[data-part]', 'click', function (button) { selectModule(button.dataset.part); });
    on('[data-pair]', 'change', function (select) { pickPair(Number(select.dataset.pair), select.value); shown(); again('[data-pair="' + select.dataset.pair + '"]'); });
    on('[data-easy]', 'click', function (button) {
      const what = button.dataset.easy;
      if (what === 'more') { showView('full'); return; }
      if (what === 'up') { selectedModuleId = null; renderModulesPane(); renderCanvas(); renderInspector(); return; }
      if (what === 'usual-pair') { setCheckinPair('', ''); shown(); return; }
      if (what === 'copy') { duplicateModule(module); return; }
      if (what === 'delete') { removeModule(module); return; }
      if (what === 'front' || what === 'behind') { putInOrder(module, what === 'front'); shown(); again('[data-easy="' + what + '"]'); return; }
      if (what === 'hide') { if (makesRoom()) moveAll(checkinClose(documentModel.modules, module)); commitEnabled(module, false); selectedModuleId = null; shown('Hidden. Show it again under “Not on the picture”.'); return; }
      if (what === 'picture') { openAssetPicker(function (path) { commitProp(module, 'src', path); shown(); }); return; }
      if (what === 'ad-picture') { openAssetPicker(function (path) { commitProp(module, 'images', Render.adPictures(module.props).concat([path]).slice(0, 8)); shown(); }); return; }
      if (what === 'logo') { openAssetPicker(function (path) { documentModel.brand.logo = path; shown(); }); return; }
      if (what === 'no-logo') { documentModel.brand.logo = ''; shown(); return; }
      if (what === 'back-picture') { openAssetPicker(function (path) { documentModel.canvas.backgroundImage = path; documentModel.canvas.backgroundFit = documentModel.canvas.backgroundFit || 'cover'; shown(); }); return; }
      if (what === 'no-back') { delete documentModel.canvas.background; delete documentModel.canvas.backgroundImage; delete documentModel.canvas.backgroundFit; shown(); }
    });
  }

  // in front of, or behind, everything else on the picture
  function putInOrder(module, front) {
    const rest = documentModel.modules.filter(function (other) { return other !== module; }).sort(function (a, b) { return a.order - b.order; });
    (front ? rest.concat([module]) : [module].concat(rest)).forEach(function (other, index) { other.order = index; });
  }

  // Where something new covers the least, and above all not the middle of a
  // part, where its words are.
  function freePlace(modules, w, h) {
    const over = function (x, y, box) {
      return Math.max(0, Math.min(x + w, box.x + box.w) - Math.max(x, box.x)) * Math.max(0, Math.min(y + h, box.y + box.h) - Math.max(y, box.y));
    };
    const there = modules.filter(function (module) { return module.enabled !== false; }).map(function (module) { return module.layout; });
    let best = null;
    for (let y = 2; y <= 98 - h; y += 2) {
      for (let x = 2; x <= 98 - w; x += 4) {
        const cost = there.reduce(function (sum, box) {
          return sum + over(x, y, box) + 4 * over(x, y, { x: box.x, y: box.y + box.h / 4, w: box.w, h: box.h / 2 });
        }, 0);
        if (!best || cost < best.cost - 0.01) best = { x: x, y: y, cost: cost };
      }
    }
    return best ? { x: best.x, y: best.y } : { x: Math.max(0, (100 - w) / 2), y: Math.max(0, (100 - h) / 2) };
  }

  // New words say Welcome in every language until other words take their
  // place; a picture is picked first: never an empty block on the picture.
  function newWords() {
    return { text: readyWords('greetBoard', airportContext.iata, window.BoardStrings, {}) || { en: 'Welcome' }, size: WORD_SIZES.text.medium, uppercase: false };
  }
  // ── ROOM ON A CHECK-IN SCREEN (v24278) ──────────────────────────────────
  // Its parts fill it from top to bottom, so something new has no free corner
  // to land in: it was put over the flights and the counters. It gets a place
  // of its own instead. A part alone in its row gives it the right half; else
  // it gets a new row under the counters, for which the flights, and then the
  // counters, give some of their height. Nothing when there is none left.
  const ROOM = { image: [12, 18], 'flight-assignment': [24, 38], 'counter-status': [18, 28], 'queue-guidance': [8, 8] };
  const GIVES = { 'flight-assignment': 24, 'counter-status': 18 };
  const WAS = { 'flight-assignment': 38, 'counter-status': 28 };
  function tidyBox(box) {
    const round = function (value) { return Math.round(value * 100) / 100; };
    return { x: round(box.x), y: round(box.y), w: round(box.w), h: round(box.h) };
  }
  function boxesMeet(a, b) { return a.x < b.x + b.w - 0.3 && b.x < a.x + a.w - 0.3 && a.y < b.y + b.h - 0.3 && b.y < a.y + a.h - 0.3; }
  function onPicture(modules) { return modules.filter(function (module) { return module.enabled !== false; }); }
  // the flights and the counters, the upper one first, when they stand across the screen
  function roomGivers(modules) {
    return onPicture(modules).filter(function (module) { return GIVES[module.type] && module.layout.w >= 85; }).sort(function (a, b) { return a.layout.y - b.layout.y; });
  }
  // Where it goes, and what moves for it: { layout, moves: [[module, layout]] }, or null.
  function checkinRoom(modules, type) {
    const least = (ROOM[type] || [8, 12])[0], most = (ROOM[type] || [8, 12])[1], gap = 2;
    const there = onPicture(modules), givers = roomGivers(modules);
    // the right half of a row that one part has to itself
    const alone = there.find(function (module) {
      const at = module.layout;
      return !GIVES[module.type] && module.type !== 'airline-brand' && at.w >= 85 && at.h >= least && at.h <= 30 && !there.some(function (other) { return other !== module && boxesMeet(other.layout, at); });
    });
    if (alone && !GIVES[type]) {
      const at = alone.layout, half = (at.w - 1) / 2;
      return { layout: tidyBox({ x: at.x + half + 1, y: at.y, w: half, h: at.h }), moves: [[alone, tidyBox({ x: at.x, y: at.y, w: half, h: at.h })]] };
    }
    if (!givers.length) return null;
    const first = givers[0], last = givers[givers.length - 1], end = last.layout.y + last.layout.h;
    // something of their own stands between them: the column is not ours to move
    const column = { x: last.layout.x, y: first.layout.y, w: last.layout.w, h: end - first.layout.y };
    if (there.some(function (module) { return givers.indexOf(module) === -1 && boxesMeet(module.layout, column); })) return null;
    const spare = givers.reduce(function (sum, module) { return sum + Math.max(0, module.layout.h - GIVES[module.type]); }, 0);
    const high = Math.min(most, spare - gap);
    if (high < least) return null;
    let need = high + gap;
    const taken = new Map();
    Object.keys(GIVES).forEach(function (name) {
      givers.filter(function (module) { return module.type === name; }).forEach(function (module) {
        const some = Math.min(need, Math.max(0, module.layout.h - GIVES[name]));
        taken.set(module, some); need -= some;
      });
    });
    let up = 0;
    const moves = givers.map(function (module) {
      const at = module.layout, now = tidyBox({ x: at.x, y: at.y - up, w: at.w, h: at.h - taken.get(module) });
      up += taken.get(module);
      return [module, now];
    });
    return { layout: tidyBox({ x: last.layout.x, y: end - high, w: last.layout.w, h: high }), moves: moves };
  }
  // The other way round, for a part that was deleted or hidden: the one beside
  // it takes its half, or its row goes back to the flights and the counters.
  function checkinClose(modules, gone) {
    const at = gone.layout, there = onPicture(modules).filter(function (module) { return module !== gone; });
    const made = (Schema.MODULE_REGISTRY.checkin.find(function (part) { return part.type === gone.type; }) || {}).layout;
    // a part in the place it was made in: the TV gives that away by itself,
    // and it comes back there with "Show"
    if (made && ['x', 'y', 'w', 'h'].every(function (key) { return Math.abs(made[key] - at[key]) < 0.5; })) return [];
    const beside = there.filter(function (module) { return module.layout.y < at.y + at.h - 0.3 && at.y < module.layout.y + module.layout.h - 0.3; });
    if (beside.length === 1) {
      const other = beside[0].layout;
      return Math.abs(other.y - at.y) < 0.3 && Math.abs(other.h - at.h) < 0.3 && at.w < 50 && other.w < 50 && !boxesMeet(other, at)
        ? [[beside[0], tidyBox({ x: Math.min(other.x, at.x), y: other.y, w: Math.max(other.x + other.w, at.x + at.w) - Math.min(other.x, at.x), h: other.h })]] : [];
    }
    const givers = roomGivers(there);
    if (beside.length || !givers.length || at.w < 85) return [];
    // the flights or the counters themselves, after something was added: the
    // other one takes their height (the TV knows only the place they were made in)
    if (GIVES[gone.type] && givers.length === 1) {
      const box = givers[0].layout, from = Math.min(box.y, at.y), to = Math.max(box.y + box.h, at.y + at.h);
      const all = tidyBox({ x: box.x, y: from, w: box.w, h: to - from });
      return there.some(function (module) { return module !== givers[0] && boxesMeet(module.layout, all); }) ? [] : [[givers[0], all]];
    }
    const last = givers[givers.length - 1], end = last.layout.y + last.layout.h;
    if (at.y < end - 0.3) return [];
    const between = there.filter(function (module) { return givers.indexOf(module) === -1 && module.layout.y >= end - 0.3 && module.layout.y < at.y; });
    const back = at.h + 2, given = new Map();
    let left = back;
    Object.keys(WAS).forEach(function (name) {
      const module = givers.find(function (item) { return item.type === name; });
      const some = module ? Math.min(left, Math.max(0, WAS[name] - module.layout.h)) : 0;
      if (module) given.set(module, some);
      left -= some;
    });
    given.set(givers[0], (given.get(givers[0]) || 0) + left);
    let down = 0;
    return givers.map(function (module) {
      const box = module.layout, now = tidyBox({ x: box.x, y: box.y + down, w: box.w, h: box.h + (given.get(module) || 0) });
      down += given.get(module) || 0;
      return [module, now];
    }).concat(between.map(function (module) { const box = module.layout; return [module, tidyBox({ x: box.x, y: box.y + back, w: box.w, h: box.h })]; }));
  }
  function moveAll(moves) { moves.forEach(function (move) { move[0].layout = move[1]; }); }
  // only where its parts are placed as everybody sees them: not in a state of More tools
  function makesRoom() { return view === 'simple' && documentModel.family === 'checkin' && !overrideTargetScene(); }
  const NO_ROOM = 'There is no room left on this screen. Delete or hide a part first.';

  function easyAdd(type) {
    // on a check-in screen words are one more message, in the look of the one at its foot
    const kind = type === 'text' && makesRoom() ? 'passenger-message' : type;
    const full = function () { return makesRoom() && roomGivers(documentModel.modules).length > 0 && !checkinRoom(documentModel.modules, kind); };
    if (full()) { toast(NO_ROOM); return; }
    const place = function (props) {
      const room = makesRoom() ? checkinRoom(documentModel.modules, kind) : null;
      if (room) {
        const order = topOrder();
        const added = Schema.normalizeModule({ type: kind, order: order, props: kind === 'passenger-message' ? { title: props.text } : type === 'clock' ? {} : props, layout: room.layout }, documentModel.family, order);
        moveAll(room.moves);
        documentModel.modules.push(added);
        selectedModuleId = added.id;
        renderCanvas(); renderEasyPanel(true); saveDraft();
        return;
      }
      const layout = Schema.moduleLayoutDefaults(documentModel.family, type);
      const ratio = documentModel.canvas.width / documentModel.canvas.height;
      const sized = type === 'text' || type === 'clock' ? sizedLayout(type, layout, 'medium', ratio) : layout;
      const free = freePlace(documentModel.modules, sized.w, sized.h);
      const top = documentModel.modules.reduce(function (most, module) { return Math.max(most, module.order); }, -1) + 1;
      const module = Schema.normalizeModule({ type: type, order: top, props: props, layout: clampLayout({ x: free.x, y: free.y, w: sized.w, h: sized.h }, true) }, documentModel.family, top);
      documentModel.modules.push(module);
      selectedModuleId = module.id;
      renderCanvas(); renderEasyPanel(true); saveDraft();
    };
    if (type === 'image') { openAssetPicker(function (path) { place({ src: path }); }); return; }
    if (type === 'text') { place(newWords()); return; }
    place(type === 'clock' ? { size: WORD_SIZES.clock.medium } : {});
  }

  /* Put it on a TV -------------------------------------------------------- */

  // What is asked, and what was done: publishing is kept apart from the TV,
  // so a TV that did not take it is asked again without publishing again.
  // (publishedAs, by design: the version and the design as it was then)
  let tv = null;
  const publishedAs = {};

  function putOnTv(send) {
    saveDraft();
    tv = { asks: null, asked: 0, words: null, at: 0, code: '', change: null, added: '', error: '', send: send === true, site: undefined };
    tvNext();
  }

  function tvNext() {
    if (Sign && Sign.token && !cloud.loaded) {
      // signed in, and the server has not answered yet: not a reason to ask again
      easyWindow('Put it on the board', '<p class="easy-line">One moment…</p>', [['Cancel', easyClose]]);
      refreshCloud().then(function () { if ($('#easyDialog').open) tvNext(); });
      return;
    }
    if (!cloud.signedIn) {
      signInWindow(cloud.ended ? 'Your sign-in has ended' : 'Sign in first', cloud.ended ? 'Your design is kept. Sign in again to go on.' : 'Then you can put it on the board.', tvNext);
      return;
    }
    if (cloud.failed) {
      easyWindow('The server did not answer', '<p>Your design is kept. Check the internet, then try again.</p>', [['Close', easyClose], ['Try again', function () { easyBusy('Trying…'); refreshCloud().then(tvNext); }, 'go']]);
      return;
    }
    if (!cloud.canChange) {
      easyWindow('You can look, not change', '<p>Only an Admin or a Manager of ' + escapeHTML(airportContext.iata) + ' can do that.' + (cloud.docs[documentModel.id] ? '' : ' Your design is kept on this computer.') + '</p>', [['Close', easyClose], ['Use another name', function () { Sign.logout(); refreshCloud().then(tvNext); }, 'go']]);
      return;
    }
    if (!tv.asks) tv.asks = neverChosen(documentModel);
    if (tv.asked < tv.asks.length) { tvAsk(''); return; }
    if (!tv.words) tv.words = missingWords(documentModel);
    if (tv.at < tv.words.length) { tvWords(''); return; }
    const left = missingWords(documentModel);
    if (left.length) { tv.words = left; tv.at = 0; tvWords(''); return; }
    if (tv.send) { tvSend(''); return; }
    if (documentModel.family === 'baggage') { tvOnlyHere(''); return; }
    easyWindow(siteCan() ? 'Where should it show?' : 'Which TV?', '<p class="easy-line">Looking for the TVs of ' + escapeHTML(airportContext.iata) + '…</p>', [['Cancel', easyClose]]);
    Promise.all([loadScreensList(), siteKnown()]).then(function () { if ($('#easyDialog').open) tvWhich(cloud.screens ? '' : 'The list of TVs could not be read. Check the internet, then press Try again.'); });
  }

  // WHAT A CHECK-IN SCREEN HAS TO KNOW FIRST: whose counters, and which ones.
  // Asked when nobody ever said; a part that is not on the screen asks for
  // nothing, and a screen that was published said it then.
  function neverChosen(doc) {
    if (doc.family !== 'checkin') return [];
    const there = function (types) { return doc.modules.filter(function (module) { return module.enabled !== false && types.indexOf(module.type) !== -1; }); };
    const airline = there(['airline-brand', 'flight-assignment']), desks = there(['counter-status']);
    const before = !!(cloud.docs[doc.id] && cloud.docs[doc.id].published);
    return (airline.length && !before && !airline.some(function (module) { return module.props.airline; }) && allAirlinesSaid().indexOf(doc.id) === -1 ? ['airline'] : [])
      .concat(desks.length && !desks.every(function (module) { return Render.countersChosen(module.props); }) ? ['counters'] : []);
  }
  // one window back: the last thing asked for, or out
  function tvBack() {
    while (tv.words && tv.at > 0) {
      tv.at -= 1;
      // what was taken off the screen is not asked for again
      if (moduleById(tv.words[tv.at].module) && wordHome(tv.words[tv.at])) { tvWords(''); return; }
    }
    if (tv.asks && tv.asked > 0) { tv.asked -= 1; tvAsk(''); return; }
    easyClose();
  }
  function tvAsk(error, typed) {
    const what = tv.asks[tv.asked];
    const next = function () { saveDraft(); if (view === 'simple') { renderCanvas(); renderEasyPanel(true); } tv.asked += 1; tvNext(); };
    if (what === 'airline') {
      const now = airlineNow() || (allAirlinesSaid().indexOf(documentModel.id) === -1 ? null : '');
      easyWindow('Which airline checks in here?', '<p>The TV shows its flights.</p><label class="easy-field"><span>Airline</span><select id="tvAirline" data-first>' + airlineOptions(now) + '</select></label><p class="easy-line" data-no-flights>' + escapeHTML(noFlightsLine(now)) + '</p>' + errorLine(error), [['Back', tvBack], ['Next', function () {
        const picked = $('#tvAirline').value;
        if (picked === '?' || picked === undefined) { tvAsk('Pick an airline, or All airlines.'); return; }
        inDesign(function () { setAirline(picked); });
        next();
      }, 'go']]);
      $('#tvAirline').addEventListener('change', function () { $('#easyDialogBody [data-no-flights]').textContent = noFlightsLine($('#tvAirline').value); });
      return;
    }
    const desks = documentModel.modules.filter(function (module) { return module.type === 'counter-status'; });
    const said = desks.find(function (module) { return Render.countersChosen(module.props); });
    const now = typed || (said ? countersOf(said.props) : { from: '', to: '' });
    const field = function (id, label, value) { return '<label class="easy-field"><span>' + label + '</span><input type="number" min="1" max="99" inputmode="numeric" id="' + id + '" value="' + value + '"></label>'; };
    easyWindow('Which counters?', '<p>For one counter, type only the first.</p><div class="easy-two">' + field('tvFrom', 'From counter', now.from) + field('tvTo', 'To counter', now.to) + '</div>' + errorLine(error) +
      '<div class="easy-row"><button type="button" class="easy-button" data-tv="none">Show no counters</button></div>', [['Back', tvBack], ['Next', function () {
      const from = $('#tvFrom').value.trim(), to = $('#tvTo').value.trim();
      if (!from && !to) { tvAsk('Type the number of a counter, or show none.'); return; }
      const range = counterRange(from || to, to || from);
      if (range.cut) { tvAsk('One screen shows 12 counters at most.', range); return; }
      inDesign(function () { desks.forEach(function (module) {
        module.enabled = true;
        commitProp(module, 'counterFrom', range.from); commitProp(module, 'counterTo', range.to); commitProp(module, 'counters', null);
        commitProp(module, 'closedCounters', (module.props.closedCounters || []).map(Number).filter(function (number) { return number >= range.from && number <= range.to; }));
      }); });
      next();
    }, 'go']]);
    $('#easyDialogBody [data-tv="none"]').addEventListener('click', function () { desks.forEach(function (module) { module.enabled = false; }); next(); });
  }
  // in the design itself, not in the state that More tools has open
  function inDesign(run) {
    const state = selectedScene;
    selectedScene = 'default';
    try { run(); } finally { selectedScene = state; }
  }

  // where the words of a missing item are written: the part, or a state of it
  function wordHome(item) {
    const module = moduleById(item.module);
    if (!item.scene) return module && module.props;
    const scene = documentModel.scenes.find(function (entry) { return entry.id === item.scene; });
    const entry = scene && scene.overrides && scene.overrides[item.module];
    return entry && entry.props;
  }

  function tvWords(error) {
    const item = tv.words[tv.at];
    const home = wordHome(item);
    const module = moduleById(item.module);
    if (!home || !module) { tv.at += 1; tvNext(); return; }
    const back = tvBack;
    const next = function () { saveDraft(); if (view === 'simple') { renderCanvas(); renderEasyPanel(true); } tv.at += 1; tvNext(); };
    const count = tv.words.length > 1 ? ' (' + (tv.at + 1) + ' of ' + tv.words.length + ')' : '';
    const takeOff = function () {
      if (item.scene) delete home[item.prop];
      else if (module.type === 'text' || module.type === 'image') documentModel.modules = documentModel.modules.filter(function (other) { return other.id !== module.id; });
      else delete home[item.prop];
      if (selectedModuleId && !selectedModule()) selectedModuleId = null;
      next();
    };
    if (item.prop === 'src') {
      easyWindow('A picture is missing' + count, '<p>Choose one, or take it off the screen.</p>' + (home.src ? '<p class="easy-preview"><img src="' + escapeHTML(home.src) + '" alt=""></p>' : '') + errorLine(error) +
        '<div class="easy-row"><button type="button" class="easy-button" data-tv="picture">' + (home.src ? 'Choose another picture' : 'Choose a picture') + '</button><button type="button" class="easy-button" data-tv="off">Take it off the screen</button></div>',
        [['Back', back], ['Next', function () { if (home.src) next(); else tvWords('Choose a picture, or take it off the screen.'); }, 'go']]);
      $('#easyDialogBody [data-tv="picture"]').addEventListener('click', function () { openAssetPicker(function (path) { home.src = path; keepSoon(); tvWords(''); }, '', onBoard() ? Boards.picture : null); });
      $('#easyDialogBody [data-tv="off"]').addEventListener('click', takeOff);
      return;
    }
    const value = home[item.prop];
    const said = wordIn(value, mainLanguage()) || NINE.map(function (code) { return wordIn(value, code); }).filter(Boolean)[0] || '';
    const most = onBoard() ? Boards.mostLetters(module) : 0;
    const fields = wordFields(item.missing, value, function (map) { home[item.prop] = map || { }; keepSoon(); }, most);
    easyWindow('Some words are missing' + count, '<p>This screen shows ' + languageNames(Render.languagesOf(documentModel)) + '. Fill in what is missing, or pick a ready message.</p>' +
      (said ? '<blockquote>' + escapeHTML(said) + '</blockquote>' : '') + errorLine(error) +
      '<div class="easy-row"><button type="button" class="easy-button" data-tv="ready">Pick a ready message</button><button type="button" class="easy-button" data-tv="off">Take these words off</button></div>' + fields.html,
      [['Back', back], ['Next', function () {
        const left = languagesLeft(home[item.prop]);
        if (left.length) tvWords('Still to fill in: ' + languageNames(left) + '.'); else next();
      }, 'go']]);
    fields.bind();
    $('#easyDialogBody [data-tv="ready"]').addEventListener('click', function () { pickReady(function (map) { home[item.prop] = map; next(); }, function () { tvWords(''); }, most); });
    $('#easyDialogBody [data-tv="off"]').addEventListener('click', takeOff);
  }

  function showsNow(screen, id) {
    if (screen.design === id) return 'Shows this design now';
    if (screen.design) return 'Shows “' + (cloud.docs[screen.design] || { name: 'another design' }).name + '” now';
    // a check-in TV has no board of its own, and a TV added a moment ago still shows its code
    if (screen.board === 'checkin' || tv && tv.added === screen.code) return 'Nothing on it yet';
    // v24283 — with no design of its own, the board of the airport on the website
    const site = (cloud.boardDesigns || {})[screen.board];
    if (site) return site === id ? 'Shows this design now, from the website' : 'Shows “' + (cloud.docs[site] || { name: 'the website board' }).name + '” now, from the website';
    return 'Shows ' + normalWords(screen) + ' now';
  }

  function tvWhich(error) {
    tv.error = error || '';
    const id = documentModel.id, family = documentModel.family;
    const all = screensHere() || [];
    const mine = all.filter(function (screen) { return screen.board === family; });
    const others = all.filter(function (screen) { return screen.board !== family; });
    // v24283 — a design of the real board can be the board of the airport on
    // the website: the first choice, picked until a TV is. There already, it is
    // no choice any more, unless the design has changed since: then the green
    // button sends the change (siteBehind)
    const site = siteCan(), there = site && onWebsite(id), older = there && siteBehind(id), choice = site && (!there || older);
    if (choice && tv.site === undefined) tv.site = !tv.code;
    if (!choice) tv.site = false;
    const picked = tv.site ? null : all.find(function (screen) { return screen.code === tv.code; });
    const row = function (screen) {
      return '<button type="button" class="easy-choice" data-tv-code="' + escapeHTML(screen.code) + '" aria-pressed="' + (!tv.site && screen.code === tv.code) + '"><strong>' + escapeHTML(screen.name) + '</strong><small>' + escapeHTML(showsNow(screen, id)) + '</small></button>';
    };
    const siteRow = site ? '<div class="easy-list"><button type="button" class="easy-choice" data-tv-site aria-pressed="' + !!tv.site + '"' + (choice ? '' : ' disabled') + '><strong>' + escapeHTML(siteName()) + '</strong><small>' +
      (older ? SITE_OLDER : there ? 'On the website now' : 'and every TV that has no design of its own') + '</small></button></div>' : '';
    const also = all.filter(function (screen) { return screen.design === id && screen.code !== tv.code; }).map(function (screen) { return screen.name; });
    const notes = (picked && picked.board !== family ? '<p class="easy-line">' + escapeHTML(picked.name + ' ' + showsNow(picked, id).replace(/^S/, 's').replace(/^N/, 'has n')) + '. It changes to this design.</p>' : '') +
      (picked && also.length ? '<p class="easy-line">' + escapeHTML(also.join(', ')) + (also.length === 1 ? ' shows' : ' show') + ' this design too, and ' + (also.length === 1 ? 'changes' : 'change') + ' with it.</p>' : '');
    easyWindow(site ? 'Where should it show?' : 'Which TV?', siteRow + (site && (mine.length || cloud.screens) ? '<p class="easy-line">Or on one TV:</p>' : '') +
      (mine.length ? '<div class="easy-list">' + mine.map(row).join('') + '</div>' : cloud.screens ? '<p class="easy-line">No TV of ' + escapeHTML(airportContext.iata) + ' shows ' + (family === 'checkin' ? 'check-in' : SHOWS[family] || 'this') + ' yet.</p>' : '') +
      (others.length ? '<details class="easy-others"' + (picked && picked.board !== family ? ' open' : '') + '><summary>Use a TV that shows something else</summary><div class="easy-list">' + others.map(row).join('') + '</div></details>' : '') +
      '<div class="easy-row"><button type="button" class="easy-button" data-tv="add">＋ Add a new TV</button><button type="button" class="easy-button" data-tv="here">Just show it on this computer</button>' +
      (there ? '<button type="button" class="easy-button" data-tv="site-off">Take it off the website</button>' : '') +
      (picked && picked.design === id ? '<button type="button" class="easy-button" data-tv="off">Take it off ' + escapeHTML(picked.name) + '</button>' : '') + '</div>' + notes + errorLine(tv.error),
      [['Back', tvBack],
        tv.site ? (older ? [SITE_UPDATE, function () { tvSend(''); }, 'go'] : ['Put it on the website', putOnSite, 'go'])
          : cloud.screens ? ['Put it on ' + (picked ? picked.name : 'a TV'), function () { putItOn(picked); }, 'go', !picked] : ['Try again', tvNext, 'go']]);
    if (choice) $('#easyDialogBody [data-tv-site]').addEventListener('click', function () { tv.site = true; tv.code = ''; tv.change = null; tvWhich(''); });
    if (there) $('#easyDialogBody [data-tv="site-off"]').addEventListener('click', function () { askSiteOff(function () { tvWhich(''); }); });
    $$('#easyDialogBody [data-tv-code]').forEach(function (button) { button.addEventListener('click', function () {
      tv.site = false;
      tv.code = button.dataset.tvCode;
      const screen = all.find(function (item) { return item.code === tv.code; });
      tv.change = null;
      // a TV that becomes a gate screen is asked which gate
      if (screen.board !== family && family === 'gids') { tvAdd({ code: screen.code, name: screen.name, gate: screen.before ? screen.before.gate : '', belt: '', known: true }, ''); return; }
      tvWhich('');
      const now = $('#easyDialogBody [data-tv-code="' + tv.code + '"]');
      if (now) now.focus();
    }); });
    $('#easyDialogBody [data-tv="add"]').addEventListener('click', function () { tvAdd({ code: '', name: '', gate: '', belt: '' }, ''); });
    $('#easyDialogBody [data-tv="here"]').addEventListener('click', showHere);
    if (picked && picked.design === id) $('#easyDialogBody [data-tv="off"]').addEventListener('click', function () { askOff(picked, function () { tvWhich(''); }); });
  }

  // ── THE BOARD OF THE AIRPORT ON THE WEBSITE (v24283) ─────────────────────
  // A design made on the real board of a flight list, a gate or a belt can be
  // the board of its airport: every board of it on the website, and every TV
  // with no design of its own on its line, shows it. The server keeps which,
  // in the record of the airport (POST /api/studio/designs/{AP}/{id}/main);
  // the list of designs says it (cloud.boardDesigns). It is published first,
  // and a change made after is sent with Update the website (#easyBehind):
  // nothing goes to the website at each change.
  const SITE_OLDER = 'The website shows the older version.';
  const SITE_UPDATE = 'Update the website';
  // as the server answers it: an id for each kind of board, and nothing else
  function siteKept(value) {
    const kept = {};
    if (value && typeof value === 'object' && !Array.isArray(value)) ['fids', 'gids', 'bids'].forEach(function (family) { if (typeof value[family] === 'string' && value[family]) kept[family] = value[family]; });
    return kept;
  }
  function onWebsite(id) { const kept = cloud.boardDesigns || {}; return !!id && Object.keys(kept).some(function (family) { return kept[family] === id; }); }
  function siteName() { return 'The ' + airportContext.iata + ' board on the website'; }
  // a design that can be it, opened by somebody who may change the airport
  function siteCan() { return !!cloud.canChange && onBoard(); }
  // the board of the airport, as anyone sees it
  function siteAddress() { return '../' + documentModel.family + '?ap=' + encodeURIComponent(airportContext.iata); }
  // on: true puts the design that is open there, false takes it off; the
  // problem in one sentence, or ''
  function siteSet(id, on) {
    return api('POST', '/api/studio/designs/' + encodeURIComponent(airportContext.iata) + '/' + encodeURIComponent(id) + '/main', { on: on }).then(function (answer) {
      if (answer.status !== 200) return plainRefusal(answer, on ? 'It was not put on the website' : 'It was not taken off the website');
      cloud.boardDesigns = siteKept(answer.data.boardDesigns);
      return '';
    });
  }
  function putOnSite() {
    const id = documentModel.id;
    easyBusy('Putting it on the website…');
    publishOnce().then(function (ok) {
      if (!ok) { notPublished(tvWhich); return; }
      return siteSet(id, true).then(function (problem) {
        if (answerEnded(problem)) return;
        if (problem) { tvWhich('The design is saved. ' + problem); return; }
        tv.site = false;
        updateSaveState();
        siteDone();
      });
    });
  }
  function answerEnded(problem) { if (!/sign in again/i.test(problem || '')) return false; refreshCloud().then(tvNext); return true; }
  function siteDone() {
    const close = function () { easyClose(); if (view === 'start') renderStart(); };
    const draw = function (error) {
      easyWindow('Done', '<p class="easy-done">' + escapeHTML(siteName()) + ' shows it within about a minute.</p><p class="easy-line">So does every TV of ' + escapeHTML(airportContext.iata) + ' without its own design.</p>' + errorLine(error) +
        '<div class="easy-row"><a class="easy-button" href="' + escapeHTML(siteAddress()) + '" target="_blank" rel="noopener">Look at it</a><button type="button" class="easy-button" data-tv="site-off">Take it off the website</button></div>', [['Close', close, 'go']]);
      $('#easyDialogBody [data-tv="site-off"]').addEventListener('click', function () {
        easyBusy('Taking it off…');
        siteSet(documentModel.id, false).then(function (problem) { if (!answerEnded(problem)) { if (problem) draw(problem); else siteOffDone(); } });
      });
    };
    draw('');
  }
  function askSiteOff(back) {
    const draw = function (error) {
      easyWindow('Take it off the website?', '<p>' + escapeHTML(siteName()) + ' goes back to its usual look. Your design is kept.</p>' + errorLine(error),
        [[back ? 'Back' : 'Cancel', back || easyClose], ['Take it off the website', function () {
          easyBusy('Taking it off…');
          siteSet(documentModel.id, false).then(function (problem) { if (!answerEnded(problem)) { if (problem) draw(problem); else siteOffDone(); } });
        }, 'go']]);
    };
    draw('');
  }
  function siteOffDone() {
    updateSaveState();
    easyWindow('Done', '<p class="easy-done">' + escapeHTML(siteName()) + ' shows its usual look within about a minute. Your design is kept.</p>', [['Close', function () { easyClose(); if (view === 'start') renderStart(); }, 'go']]);
  }

  // The checks of the settings page (screenProblem), in the same words.
  function newTvProblem(fields, board) {
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(fields.code)) return 'The code is the six letters and numbers on the TV. It never has I, O, 0 or 1.';
    if (!fields.name) return 'Give the TV a name, like Gate 4 or Check-in left.';
    if (board === 'gids' && fields.gate && !/^[A-Z]?[0-9]{1,3}[A-Z]?$/.test(fields.gate)) return 'A gate looks like 4, A4, C77 or 12B.';
    if (board === 'bids' && fields.belt && !/^[A-Z0-9]{1,3}(-[A-Z0-9]{1,3})?$/.test(fields.belt)) return 'A belt looks like 2, 4A or 1-4.';
    return '';
  }

  function tvAdd(fields, error) {
    const family = documentModel.family;
    const iata = airportContext.iata;
    easyWindow(fields.known ? 'Which gate is it at?' : 'Add a new TV', (fields.known ? '' : '<p>On the TV, open <b>fids.orionconnected.com/screen</b>. It shows a code. Type it here.</p>') +
      '<form id="easyNewTv"><label class="easy-field"' + (fields.known ? ' hidden' : '') + '><span>Code on the TV</span><input id="easyCode" class="easy-code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + escapeHTML(fields.code) + '"' + (fields.known ? ' readonly' : '') + '></label>' +
      '<label class="easy-field"><span>Name</span><input id="easyTvName" maxlength="48" autocomplete="off" placeholder="' + ({ gids: 'Gate 4', checkin: 'Check-in left', bids: 'Baggage hall' }[family] || 'Departures hall') + '" value="' + escapeHTML(fields.name) + '"></label>' +
      (family === 'gids' ? '<label class="easy-field"><span>Gate number</span><input id="easyGate"' + (fields.known ? ' data-first' : '') + ' maxlength="5" autocomplete="off" placeholder="4" value="' + escapeHTML(fields.gate) + '"></label><p class="easy-line">Empty: the TV picks a gate.</p>' : '') +
      (family === 'bids' ? '<label class="easy-field"><span>Belt number</span><input id="easyBelt" maxlength="7" autocomplete="off" placeholder="2" value="' + escapeHTML(fields.belt) + '"></label><p class="easy-line">Empty: every belt.</p>' : '') +
      errorLine(error) + '<div class="easy-foot"><button type="button" class="easy-button" id="easyNewBack">Back</button><button type="submit" class="easy-button easy-go">' + (fields.known ? 'Use this TV' : 'Add this TV') + '</button></div></form>');
    $('#easyNewBack').addEventListener('click', function () { if (fields.known) tv.code = ''; tvWhich(''); });
    $('#easyNewTv').addEventListener('submit', function (event) {
      event.preventDefault();
      const value = function (selector) { const node = $(selector); return node ? node.value.trim() : ''; };
      const sent = { code: value('#easyCode').toUpperCase().replace(/[^A-Z0-9]/g, ''), name: value('#easyTvName'), gate: value('#easyGate').toUpperCase(), belt: value('#easyBelt').toUpperCase(), known: fields.known };
      const problem = newTvProblem(sent, family);
      if (problem) { tvAdd(sent, problem); return; }
      const there = (cloud.screens || []).find(function (screen) { return screen.code === sent.code; });
      if (there && there.airport !== iata) { tvAdd(sent, 'That code is a TV of ' + there.airport + '. Check the code on the TV.'); return; }
      tv.code = sent.code;
      if (there) {
        // it is in the list already: it is picked, and changes with the green button
        tv.change = { name: sent.name, gate: sent.gate, belt: sent.belt };
        tvWhich('');
        return;
      }
      easyBusy('Adding…');
      const body = { name: sent.name, airport: iata, board: family, gate: family === 'gids' ? sent.gate : '' };
      if (family === 'bids' && sent.belt) body.belt = sent.belt;
      api('PUT', '/api/screens/' + encodeURIComponent(sent.code), body).then(function (answer) {
        if (answer.status === 401) { refreshCloud().then(tvNext); return; }
        if (answer.status !== 200) { tv.code = ''; tvAdd(sent, answer.status === 403 ? 'That TV belongs to another airport, so it is not yours to change. Check the code on the TV.' : plainRefusal(answer, 'The TV was not added')); return; }
        tv.added = sent.code;
        loadScreensList().then(function () { tvWhich(''); });
      });
    });
  }

  // Published once as it is now; asked again only when the design has changed.
  // The version on the TVs may be from an earlier visit: the copy this browser
  // kept of it says whether it is this design (publishLocalCopy).
  function publishedNow(id) {
    const live = cloud.docs[id] && cloud.docs[id].published;
    if (!live) return false;
    // (somebody may have put another version on the TVs since)
    const last = publishedAs[id];
    if (last && last.version === live.version && last.as === documentSnapshot()) return true;
    const copy = readPublished()[id];
    const plain = function (doc) { return JSON.stringify(Object.assign({}, Schema.normalizeDocument(JSON.parse(JSON.stringify(doc))), { updatedAt: '' })); };
    return !!copy && copy.version === live.version && plain(copy.document) === plain(documentModel);
  }
  function publishOnce() {
    keepFresh();
    const id = documentModel.id;
    if (publishedNow(id)) return Promise.resolve(true);
    hushed = true;
    return cloudPublish().then(function (ok) {
      hushed = false;
      const live = ok && cloud.docs[id] && cloud.docs[id].published;
      if (live) publishedAs[id] = { version: live.version, as: documentSnapshot() };
      return ok;
    }, function () { hushed = false; return false; });
  }

  // Not published: the words window when words lack, the sign-in when it
  // ended, else the reason in one sentence.
  function notPublished(again) {
    const why = cloud.error, lacks = cloud.lacks, ask = function () { tv.words = null; tv.at = 0; tvNext(); };
    cloud.lacks = null;
    if (missingWords(documentModel).length) { ask(); return; }
    if (lacks && lacks.length) {
      // the airport has other languages by now than this page read: they are read
      // again, and the words are asked for in them
      Render.airportRecordAgain(airportContext.iata).then(function () {
        if (!$('#easyDialog').open) return;
        if (missingWords(documentModel).length) { ask(); return; }
        const langs = lacks.reduce(function (all, item) { return all.concat((item.missing || []).filter(function (lang) { return all.indexOf(lang) === -1; })); }, []);
        again('Your design is kept. Some of its words are still needed in ' + languageNames(langs) + '.');
      });
      return;
    }
    if (/sign in again/i.test(why)) { refreshCloud().then(tvNext); return; }
    again((why || 'The design was not saved: the server did not answer').replace(/\.+$/, '') + '. Your design is kept. Try again.');
  }

  function putItOn(screen) {
    const id = documentModel.id, family = documentModel.family, iata = airportContext.iata;
    const was = screen.name;
    const change = tv.change || {};
    const name = change.name || screen.name;
    easyBusy('Putting it on ' + name + '…');
    publishOnce().then(function (ok) {
      if (!ok) { notPublished(tvWhich); return; }
      const same = screen.board === family;
      const body = { name: name, airport: iata, board: family, gate: family === 'gids' ? (tv.change ? change.gate : same ? screen.gate : '') : '', design: id };
      if (family === 'bids' && tv.change) body.belt = change.belt;
      return api('PUT', '/api/screens/' + encodeURIComponent(screen.code), body).then(function (answer) {
        if (answer.status === 401) { refreshCloud().then(tvNext); return; }
        if (answer.status !== 200) {
          tvWhich(answer.status === 403 ? 'The design is saved, but ' + name + ' belongs to another airport now. Pick another TV.'
            : 'The design is saved. ' + plainRefusal(answer, name + ' did not take it'));
          return;
        }
        Object.assign(screen, tvLine(screen.code, Object.assign({}, body, answer.data.screen)));
        tvDone(screen, was);
      });
    });
  }

  // where a published design is looked at: the board itself (a gate at its
  // gate), or the player for the kinds that the Studio draws
  function playAddress(id, family, base, gate) {
    const asked = '?ap=' + encodeURIComponent(airportContext.iata) + '&design=' + encodeURIComponent(id);
    if (base !== 'board' || Boards.FAMILIES.indexOf(family) === -1) return 'player.html' + asked;
    return '../' + family + asked + (family === 'gids' && gate ? '&gate=' + encodeURIComponent(gate) : '');
  }
  function lookAddress(gate) { return playAddress(documentModel.id, documentModel.family, documentModel.base, gate); }
  // the gate of the board the Studio was opened from, or ''
  function gateAsked() {
    const asked = new URLSearchParams(location.search), gate = String(asked.get('gate') || '').toUpperCase();
    return asked.get('from') === 'gids' && /^[A-Z]?[0-9]{1,3}[A-Z]?$/.test(gate) ? gate : '';
  }

  // Done, with the way back beside it: the TV's line from before, its gate,
  // its belt and its choices, and the name it had.
  function tvDone(screen, name) {
    const close = function () { easyClose(); if (view === 'start') renderStart(); };
    const draw = function (error) {
      easyWindow('Done', '<p class="easy-done">' + escapeHTML(screen.name) + ' shows it within about a minute.</p>' +
        // v24283 — there is one published copy: the website shows it as it is now, too
        (onWebsite(documentModel.id) ? '<p class="easy-line">So does the website.</p>' : '') +
        (tv.added === screen.code ? '<p class="easy-line">If the TV still shows a code, it must be ' + escapeHTML(screen.code) + '.</p>' : '') + errorLine(error) +
        '<div class="easy-row"><a class="easy-button" href="' + escapeHTML(lookAddress(screen.gate)) + '" target="_blank" rel="noopener">Look at it</a><button type="button" class="easy-button" data-tv="back">' +
        ((screen.before || screen).board === 'checkin' ? 'Show the flight list instead' : 'Put the normal board back') + '</button></div>', [['Close', close, 'go']]);
      $('#easyDialogBody [data-tv="back"]').addEventListener('click', function () {
        easyBusy('Close');
        putNormalBack(screen, name).then(function (problem) { if (problem) draw(problem); else offDone(screen); });
      });
    };
    draw('');
  }

  // On this computer: the player in a new tab, with the real flights. The tab
  // opens with the click, or the browser would stop it, and then gets its page.
  function showHere() {
    const tab = window.open('', '_blank');
    easyBusy('Wait…');
    publishOnce().then(function (ok) {
      const again = documentModel.family === 'baggage' ? tvOnlyHere : tvWhich;
      if (!ok) { if (tab) tab.close(); notPublished(again); return; }
      if (!tab) { again('The browser stopped the new tab. Allow new tabs for this page, then try again.'); return; }
      try { tab.opener = null; } catch (error) {}
      tab.location.href = new URL(lookAddress(gateAsked()), location.href).href;
      easyWindow('It is in the new tab', '<p>For the whole screen, press F11 there. On a Mac, press Control, Command and F.</p>', [['Close', function () { easyClose(); if (view === 'start') renderStart(); }, 'go']]);
    });
  }
  function tvOnlyHere(error) {
    easyWindow('This one stays on a computer', '<p>It is for the baggage office, not for passengers.</p>' + errorLine(error), [['Close', easyClose], ['Show it on this computer', showHere, 'go']]);
  }

  /* Put together ---------------------------------------------------------- */

  function wireEasyWay() {
    $('#easyLeave').addEventListener('click', function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      leaveStudio();
    });
    $('#easyAccount').addEventListener('click', accountClick);
    $('#easyBlank').addEventListener('click', function () { makeNew('fids', true); });
    $('#easyHome').addEventListener('click', goStart);
    $('#studioExit').addEventListener('click', goStart);
    $('#studioSimple').addEventListener('click', function () { showView('simple'); });
    $('#easyName').addEventListener('change', function () { $('#studioName').value = this.value; saveDraft(); this.value = documentModel.name; });
    $('#easyName').addEventListener('keydown', function (event) { if (event.key === 'Enter') this.blur(); });
    $('#easyUndo').addEventListener('click', undo);
    $('#easyRedo').addEventListener('click', redo);
    $('#easyFull').addEventListener('click', openLivePreview);
    $('#easyPutOn').addEventListener('click', putOnTv);
    $('#easyDialogClose').addEventListener('click', function () { if (!$('#easyDialog').dataset.busy) easyClose(); });
    ['#easyDialog', '#studioDialog'].forEach(function (id) {
      $(id).addEventListener('input', typedInWindow);
      $(id).addEventListener('close', function () { typedHere = ''; });
    });
    $('#easyDialog').addEventListener('cancel', function (event) { if (event.target === this && this.dataset.busy) event.preventDefault(); });
    // closed in any way (Esc, the ×, Back): the words typed in it are saved
    $('#easyDialog').addEventListener('close', function () {
      const typed = keepNow();
      if (typed && view === 'simple') renderCanvas();
      if (typed && view === 'start') renderStart();
      if (view === 'simple') renderEasyPanel(true);
      if (view === 'start') dropUnchanged();
    });
    $('#easyBehindGo').addEventListener('click', function () { sendChange(documentModel.id); });
    $('#easyProblemGo').addEventListener('click', function () {
      const refused = cloud.refused[documentModel.id];
      if (refused && refused.next === 'signin') signInDialog();
      else { clearTimeout(cloudTimer); cloudTimer = null; cloudSave(documentModel); }
    });
    document.addEventListener('click', function (event) { if (!event.target.closest('.easy-menu-at')) closeMenu(); });
    window.addEventListener('popstate', onHistory);
  }

  // What the editor of the real boards (js/studio-board.js) works with.
  function startBoardEditor() {
    boardEditor = Boards.editor({
      airport: airportContext, document: function () { return documentModel; }, view: function () { return view; }, escape: escapeHTML, toast: toast,
      keep: saveDraft, keepSoon: keepSoon, window: easyWindow, close: easyClose,
      // a key pressed while the board in its frame had the focus: the board
      // holds it back and says which, so it acts here once, as the same key here
      key: function (name) {
        if (view === 'start' || $('#easyDialog').open || $('#studioDialog').open) return;
        if (name === 'Escape') stepBack(); else if (!anyWindowOpen()) { if (name === 'undo') undo(); else redo(); }
      },
      // the last design the board took, and the step it refused out of the history
      goBack: function (good) {
        documentModel = Schema.normalizeDocument(good);
        const now = documentSnapshot();
        while (historyUndo.length && historyUndo[historyUndo.length - 1] === now) historyUndo.pop();
        historySnapshot = now;
        updateHistoryButtons(); persistDraft(); render(); renderEasyPanel(true); scheduleCloudSave();
      },
      language: languageOf, wordIn: wordIn, languagesLeft: languagesLeft, wordsLine: wordsLine, languagesWindow: languagesWindow, isReady: isReady, pickReady: pickReady,
      readyWords: function (key) { return readyWords(key, airportContext.iata, window.BoardStrings, window.FIDS_SHARED_CITY); },
      pickPicture: function (then, allowed) { openAssetPicker(then, '', allowed); },
      library: function (then) { readLibrary().then(then); },
      videos: function (then) { readVideos().then(then); },
      upload: pictureFromHere, uploadVideo: videoFromHere, mayUpload: function () { return cloud.role === 'admin'; },
      logoRows: function () { return Render.logoRows(airportContext.iata); },
      config: function () { return api('GET', '/api/airport-config/' + encodeURIComponent(airportContext.iata)).then(function (answer) { return answer.status === 200 ? answer.data : null; }); }
    });
  }

  // What the page opens on: the design its address names, else the start page.
  // One kept only at the airport is opened when its list has been read.
  let askedFor = '';
  function openAtFirst() {
    const params = new URLSearchParams(location.search);
    const id = params.get('design') || params.get('doc') || '';
    // a draft of an older Studio that its list of designs never had: it joins it
    let draft = '';
    try { draft = localStorage.getItem(Schema.airportStorageKey(Schema.DRAFT_KEY, airportContext)) || airportContext.id === 'yqm' && localStorage.getItem(Schema.DRAFT_KEY) || ''; } catch (error) {}
    if (draft && !loadDocuments().some(function (entry) { return entry && entry.id === documentModel.id; })) persistDraft();
    if (id && (documentModel.id === id && draft || loadDocuments().some(function (entry) { return entry && entry.id === id; }))) { openDesign(id); return; }
    askedFor = id;
    showView('start');
    if (id) nameAddress(id);
  }
  function openAsked() {
    const id = askedFor;
    askedFor = '';
    if (!id || view !== 'start') return;
    if (cloud.docs[id]) { openDesign(id); return; }
    nameAddress('');
    toast(cloud.signedIn ? 'That design is not here any more.' : 'Sign in to open that design.');
  }

  /* ── Wiring ────────────────────────────────────────────────────────── */

  $('#studioApp').classList.add('is-editing');
  $('#studioSearch').addEventListener('input', renderModulesPane);
  $('#studioName').addEventListener('change', function () { saveDraft('Draft name updated.'); });
  $('#studioState').addEventListener('change', function () {
    if (this.value === '__auto') { stateMode = 'auto'; }
    else { stateMode = 'manual'; selectedScene = this.value; }
    renderScenes(); renderModulesPane(); renderCanvas(); renderInspector();
  });
  $('#studioPreview').addEventListener('click', openLivePreview);
  $('#studioPublish').addEventListener('click', publishReview);
  $('#studioAddModule').addEventListener('click', openModulePalette);
  $('#studioAddHere').addEventListener('click', openModulePalette);
  $('#studioAddScene').addEventListener('click', function () { editStateDialog(null); });
  $$('#studioInspectorTabs button').forEach(function (button) { button.addEventListener('click', function () {
    $$('#studioInspectorTabs button').forEach(function (item) { item.classList.toggle('is-active', item === button); });
    const build = button.dataset.tab === 'build';
    $('#studioBuildPane').hidden = !build;
    $('#studioInspectorBody').hidden = build;
    if (build) { renderModulesPane(); return; }
    selectedTab = button.dataset.tab;
    renderInspector();
  }); });
  $$('.studio-toolbar [data-add-block]').forEach(function (button) { button.addEventListener('click', function () { addModuleOfType(button.dataset.addBlock); }); });
  $('#studioFlights').addEventListener('click', openFlightsEditor);
  $('#studioForward').addEventListener('click', function () { shiftSelected(1); });
  $('#studioBackward').addEventListener('click', function () { shiftSelected(-1); });
  $('#studioDelete').addEventListener('click', function () { const module = selectedModule(); if (module) removeModule(module); else toast('Select a module first.'); });
  $('#studioRules').addEventListener('click', function () { editStateDialog(stateMode === 'auto' ? activeSceneId() : selectedScene); });
  $$('.library-tabs button').forEach(function (button) { button.addEventListener('click', function () { libraryTab = button.dataset.libraryTab; $$('.library-tabs button').forEach(function (item) { item.classList.toggle('is-active', item === button); }); renderModulesPane(); }); });
  $$('.rail-item').forEach(function (button) { button.addEventListener('click', function () { $$('.rail-item').forEach(function (item) { item.classList.toggle('is-active', item === button); }); openSection(button.dataset.section); }); });
  $('#studioZoomOut').addEventListener('click', function () { zoomFactor = Math.max(0.5, Math.round((zoomFactor - 0.1) * 10) / 10); renderCanvas(); });
  $('#studioZoomIn').addEventListener('click', function () { zoomFactor = Math.min(1.6, Math.round((zoomFactor + 0.1) * 10) / 10); renderCanvas(); });
  $('#studioGrid').addEventListener('click', function () { showGrid = !showGrid; this.classList.toggle('is-active', showGrid); renderCanvas(); });
  if ($('#studioSnap')) {
    $('#studioSnap').value = snapStep;
    $('#studioSnap').addEventListener('change', function () {
      snapStep = SNAP_STEPS.indexOf(this.value) !== -1 ? this.value : '0.5%';
      try { localStorage.setItem(SNAP_KEY, snapStep); } catch (error) {}
    });
  }
  $('#studioSafe').addEventListener('click', function () { showSafe = !showSafe; this.classList.toggle('is-active', showSafe); renderCanvas(); });
  $('#studioUndo').addEventListener('click', undo);
  $('#studioRedo').addEventListener('click', redo);
  const PRIMARY_FIELDS = { text: 'text', advertisement: 'headline', 'airport-header': 'title', weather: 'ticker', 'boarding-state': 'body', 'queue-guidance': 'body', 'oversize-message': 'title', 'passenger-message': 'title', 'airline-brand': 'airline', 'gate-flight': 'gate', image: 'src' };

  function moduleDoubleClick(module, target) {
    leaveAutoForEditing();
    if (module.id !== selectedModuleId) selectModule(module.id);
    if (view === 'simple' && module.type !== 'image') {
      const words = $('#easyPanel textarea, #easyPanel select');
      if (words) { words.focus(); if (words.select) words.select(); }
      return;
    }
    if (module.type === 'flight-table' || module.type === 'claim-table') {
      const rowElement = target.closest('[data-flight-index]');
      const cell = target.closest('[data-field]');
      openFlightsEditor({
        focusRow: rowElement ? Number(rowElement.dataset.flightIndex) : 0,
        focusField: cell ? cell.dataset.field : 'flight'
      });
      return;
    }
    if (module.type === 'image') {
      openAssetPicker(function (path) { commitProp(module, 'src', path); renderCanvas(); renderInspector(); saveDraft('Image placed.'); });
      return;
    }
    const field = PRIMARY_FIELDS[module.type];
    selectedTab = 'design';
    $$('#studioInspectorTabs button').forEach(function (item) { item.classList.toggle('is-active', item.dataset.tab === 'design'); });
    $('#studioBuildPane').hidden = true;
    $('#studioInspectorBody').hidden = false;
    renderInspector();
    if (field) {
      const input = $('#studioInspectorBody [data-prop="' + field + '"]');
      if (input) { input.focus(); if (input.select) input.select(); }
    }
  }

  const canvasElement = $('#studioCanvas');
  canvasElement.addEventListener('pointerdown', onCanvasPointerDown);
  canvasElement.addEventListener('pointermove', onCanvasPointerMove);
  canvasElement.addEventListener('pointerup', onCanvasPointerUp);
  canvasElement.addEventListener('pointercancel', onCanvasPointerUp);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keydown', onEscape);
  // the renderer says "resize" too when the record of the airport came in: the
  // small pictures take it, and the panel its two languages. Not while
  // something is being dragged in More tools: it is drawn when it is let go.
  window.addEventListener('resize', function () {
    if (view === 'start') { drawCheckinPictures(); return; }
    if (view !== 'simple') { if (pointerState.mode) updateZoomLabel(); else { renderCanvas(); renderScenes(); } return; }
    renderCanvas();
    const pair = $('#easyPanel').dataset.pair;
    if (pair && !onBoard() && pair !== checkinPair(documentModel).join()) renderEasyPanel();
  });
  // what was fitted before the fonts came in is fitted again with them: the
  // canvas, the state thumbnails and an open full-screen preview, as each
  // font arrives (the player does the same, studio-player.js)
  const refitAll = function () {
    Render.fitText($('#studioCanvas'));
    $$('#studioScenes .scene-thumb').forEach(function (thumb) { Render.fitText(thumb); });
    $$('.studio-preview-frame').forEach(function (frame) { Render.fitText(frame); });
    $$('#easyStart .scene-thumb').forEach(function (thumb) { Render.fitText(thumb); });
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refitAll);
  if (document.fonts && typeof document.fonts.addEventListener === 'function') document.fonts.addEventListener('loadingdone', refitAll);
  // the start page has no design open: nothing there to keep, but what was
  // typed in a window over it
  window.addEventListener('beforeunload', function () { if (view !== 'start') saveDraft(); else keepNow(); });
  // the connection is back: what waits for it goes now
  window.addEventListener('online', function () { if (cloud.refused[documentModel.id] && cloudTimer) sendWaitingSave(); });
  clockTimer = setInterval(function () {
    if (pointerState.mode) return;
    renderCanvas();
    renderScenes();
  }, 30000);
  // v24238 — a table's next page or an ad's next picture, as on the TV,
  // drawn when it changes (Render.turnOf), not on every tick
  let turnsShown = '';
  setInterval(function () {
    if (pointerState.mode || view === 'start') return;
    const modules = Render.effectiveModules(documentModel, stateMode === 'auto' ? activeSceneId() : selectedScene);
    const context = { family: documentModel.family, rows: { departures: baseRows('departures'), arrivals: baseRows('arrivals') }, nowMs: Date.now() };
    const turns = modules.map(function (module) { return Render.turnOf(module, context); }).join('|');
    if (turns === turnsShown) return;
    turnsShown = turns;
    renderCanvas();
  }, 2000);
  historySnapshot = documentSnapshot();
  startBoardEditor();
  updateSaveState();
  wireEasyWay();
  openAtFirst();

  // v24237 — signed in with the account of the boards (js/auth.js): the
  // designs of the airport are read, and saved there as they are edited
  if (Sign) Sign.init(function () {});
  $('#studioCloud').addEventListener('click', accountClick);
  refreshCloud().then(openAsked);

  async function reloadData() {
    if (requestedDataMode === 'pilot') {
      let routerFetch = null;
      try { routerFetch = await ensurePilotRouter(); } catch (error) {}
      dataAdapter = StudioData.choose({ mode: 'pilot', airport: airportContext, routerFetch: routerFetch });
    }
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
      try { weatherNow = await dataAdapter.weather(); } catch (error) { weatherNow = null; }
      flightRowsLoaded = true;
      renderCanvas(); renderScenes(); renderInspector(); updateDataStatus();
      kindPictures = null;
      if (view === 'start') renderStart();
      if (dataHealth.fallback) toast('Pilot source unavailable. Clearly labelled preview fallback data is shown.');
    } catch (error) {
      flightRowsLoaded = true;
      dataHealth = { ok: false, source: 'preview', fallback: true, reason: error && error.message || 'Airport data unavailable.' };
      renderCanvas(); renderInspector(); updateDataStatus();
      toast('Preview flight data could not be loaded.');
    }
  }
  reloadData();
})();
