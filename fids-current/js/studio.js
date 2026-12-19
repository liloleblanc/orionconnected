(function () {
  'use strict';

  const Schema = window.OrionStudioSchema;
  const Airports = window.OrionStudioAirports;
  const StudioData = window.OrionStudioData;
  const Render = window.OrionStudioRender;
  if (!Schema || !Airports || !StudioData || !Render) throw new Error('Airport Display Studio dependencies did not load.');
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
    { id: 'blank', family: 'fids', name: 'Blank canvas', description: 'An empty 16:9 display — build it yourself from blocks and modules.', format: '16:9 · HD', accent: '#8290a5' },
    { id: 'yqm-departures', family: 'fids', name: 'YQM Departures — Master', description: 'Live flights, destination weather and an advertising zone.', format: '16:9 · 4K', accent: '#2f8df4' },
    { id: 'gate-welcome', family: 'gids', name: 'Gate Welcome', description: 'Airline brand, assigned flight and boarding takeover states.', format: '16:9 · HD', accent: '#24c9a0' },
    { id: 'carousel-baggage', family: 'bids', name: 'Carousel Baggage', description: 'Arrivals, belt assignments and passenger claim messages.', format: '16:9 · HD', accent: '#f9c20b' },
    { id: 'common-use-checkin', family: 'checkin', name: 'Common-use Check-in', description: 'Airline branding, counters, queues and multilingual guidance.', format: 'Landscape + portrait', accent: '#2f8df4' },
    { id: 'ramp-baggage', family: 'baggage', name: 'Ramp Baggage Ops', description: 'Unload milestones, transfers, priority bags and system health.', format: 'Ultrawide', accent: '#24c9a0' },
    { id: 'emergency-override', family: 'fids', name: 'Emergency Override', description: 'Responsive protected takeover for every display family.', format: 'All formats', accent: '#f9c20b' }
  ];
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
  let selectedModuleId = documentModel.modules[0] && documentModel.modules[0].id;
  let selectedTab = 'design';
  let selectedScene = 'default';
  let stateMode = 'manual';
  let libraryTab = 'modules';
  let previewLanguage = documentModel.languages.primary;
  let zoomFactor = 1;
  let showGrid = true;
  let showSafe = false;
  let toastTimer = null;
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
      names.src = '../js/shared-names.js?v=24272';
      names.async = true;
      names.addEventListener('load', function () { done(); });
      names.addEventListener('error', function () { done(); });
      document.head.appendChild(names);
    });
    pilotRouterPromise = new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      script.src = '../js/feed-router.js?v=24272';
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

  function persistDraft() {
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
    documentModel.name = $('#studioName').value.trim() || 'Untitled display';
    documentModel.updatedAt = new Date().toISOString();
    captureHistory();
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

  function captureHistory() {
    const current = documentSnapshot();
    if (historySnapshot === null) { historySnapshot = current; return; }
    if (current === historySnapshot) return;
    historyUndo.push(historySnapshot);
    if (historyUndo.length > HISTORY_LIMIT) historyUndo.shift();
    historyRedo = [];
    historySnapshot = current;
    updateHistoryButtons();
  }

  function restoreSnapshot(snapshot) {
    documentModel = Schema.normalizeDocument(JSON.parse(snapshot));
    historySnapshot = documentSnapshot();
    if (!documentModel.modules.some(function (module) { return module.id === selectedModuleId; })) {
      selectedModuleId = documentModel.modules[0] && documentModel.modules[0].id || null;
    }
    if (!documentModel.scenes.some(function (scene) { return scene.id === selectedScene; })) selectedScene = 'default';
    persistDraft();
    render();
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
    $('#studioUndo').disabled = !historyUndo.length;
    $('#studioRedo').disabled = !historyRedo.length;
  }

  /* ── Model helpers ─────────────────────────────────────────────────── */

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
    saveDraft('Switched to ' + Schema.DISPLAY_FAMILIES[family].label + '.');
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

  function clampLayout(layout, keepSafe) {
    const inset = keepSafe && documentModel.canvas.safeArea ? 3 : 0;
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

  function clockNow() {
    const timezone = documentModel.airport.timezone;
    const now = new Date();
    // what the clock prints (10:10 in this preview); `now` stays real for the
    // date and the scene rules' minutes
    let shown = now;
    try { if (window.BoardStrings) shown = window.BoardStrings.clockNow(now, timezone); } catch (e) {}
    let time, date, minutes, time24 = '';
    // v24238 — the 24-hour form, for a clock block set to 24 hours
    try { time24 = shown.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timezone }).replace(/^24:/, '00:'); } catch (error) {}
    try {
      time = shown.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit', timeZone: timezone });
      date = now.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', timeZone: timezone });
      const parts = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timezone }).split(':');
      minutes = Number(parts[0]) * 60 + Number(parts[1]);
    } catch (error) {
      time = shown.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
      date = now.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
      minutes = now.getHours() * 60 + now.getMinutes();
    }
    return { time: time.replace(/\./g, '').toUpperCase(), time24: time24, date: date, minutes: minutes };
  }

  function activeSceneId() {
    if (stateMode !== 'auto') return selectedScene;
    return Render.evaluateStateRules(documentModel, {
      clock: clockNow(),
      rows: { departures: baseRows('departures'), arrivals: baseRows('arrivals') }
    });
  }

  function nextLanguageLabel() {
    const enabled = documentModel.languages.enabled;
    if (enabled.length < 2) return '';
    const index = enabled.indexOf(previewLanguage);
    const next = enabled[(index + 1 + enabled.length) % enabled.length];
    return next.toUpperCase() + ' in ' + (documentModel.languages.rotationSeconds || 12) + 's';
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
    const language = Schema.LANGUAGES.find(function (item) { return item.code === previewLanguage; }) || Schema.LANGUAGES[0];
    const activeScene = activeSceneId();
    const scene = documentModel.scenes.find(function (item) { return item.id === activeScene; });
    return Object.assign({
      airport: documentModel.airport,
      family: documentModel.family,
      canvas: documentModel.canvas,
      language: language.code,
      direction: language.direction,
      scene: activeScene,
      sceneLabel: scene ? scene.label : 'Default',
      dataBadge: dataPresentation().canvas,
      clock: clockNow(),
      weather: weatherNow,
      rows: { departures: baseRows('departures'), arrivals: baseRows('arrivals') },
      nextLanguage: nextLanguageLabel(),
      brandLogo: documentModel.brand && documentModel.brand.logo || '',
      nowMs: Date.now(),
      selectedId: selectedModuleId,
      editing: true,
      showGrid: showGrid,
      showSafe: showSafe
    }, overrides || {});
  }

  function renderCanvas() {
    const canvas = $('#studioCanvas');
    const context = renderContext();
    canvas.dataset.direction = context.direction;
    canvas.style.aspectRatio = documentModel.canvas.width + ' / ' + documentModel.canvas.height;
    canvas.style.width = 'min(' + Math.round(760 * zoomFactor) + 'px, ' + Math.round(92 * zoomFactor) + '%)';
    // v24237 — the canvas in design pixels, as the player draws it: the same
    // screen as on the TV, scaled down (css/studio-modules.css --dp)
    canvas.style.setProperty('--canvas-w', String(documentModel.canvas.width));
    canvas.innerHTML = Render.canvasHTML(documentModel, context);
    Render.fitText(canvas);
    updateZoomLabel();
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
    if (libraryTab === 'layers') { renderLayers(); return; }
    if (libraryTab === 'blocks') {
      $('#studioModules').innerHTML = '<div class="library-note">Blocks package reusable content fragments — media playlists, message sets and table presets. They arrive with the media library contract.</div>';
      return;
    }
    const query = $('#studioSearch').value.trim().toLowerCase();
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
    $('#studioModules').innerHTML = '<div class="layer-list">' + ordered.map(function (module) {
      const definition = moduleDefinition(module);
      const overridden = !!moduleOverride(module.id);
      return '<div class="layer-row' + (module.id === selectedModuleId ? ' is-active' : '') + (module.enabled === false ? ' is-off' : '') + '" data-layer="' + module.id + '">' +
        '<span>' + escapeHTML(definition.label) + (overridden ? ' <i class="override-dot" title="Overridden in this state"></i>' : '') + '</span>' +
        '<button data-move="up" title="Bring forward">↑</button>' +
        '<button data-move="down" title="Send back">↓</button>' +
        '<button data-visibility title="' + (module.enabled === false ? 'Show in this state' : 'Hide in this state') + '">' + (module.enabled === false ? '○' : '●') + '</button></div>';
    }).join('') + '</div><div class="library-note">Top of the list paints in front. Layer order is shared by every state; visibility and position can differ per state.</div>';
    $$('#studioModules .layer-row').forEach(function (row) {
      row.addEventListener('click', function (event) {
        const module = moduleById(row.dataset.layer);
        const move = event.target.closest('[data-move]');
        const visibility = event.target.closest('[data-visibility]');
        if (move) {
          const direction = move.dataset.move === 'up' ? 1 : -1;
          const sorted = documentModel.modules.slice().sort(function (a, b) { return a.order - b.order; });
          const index = sorted.indexOf(module);
          const swap = sorted[index + direction];
          if (swap) {
            const keep = module.order; module.order = swap.order; swap.order = keep;
            renderModulesPane(); renderCanvas(); saveDraft();
          }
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
    if (type === 'airline-brand') {
      return '<div class="field"><label>Airline</label><input data-prop="airline" value="' + escapeHTML(module.props.airline || '') + '" placeholder="AIR CANADA"></div>' +
        wordField(module, 'counters', 'Counter label', false, 'COUNTERS 01–04', true);
    }
    if (type === 'counter-status') {
      return '<div class="field"><label>Counters</label><input data-prop="counters" type="number" min="2" max="8" value="' + (Number(module.props.counters) || 4) + '"></div>';
    }
    if (type === 'airport-header') {
      const hasLogo = !!(documentModel.brand && documentModel.brand.logo);
      return wordField(module, 'title', 'Title override', false, 'Translated automatically') +
        wordField(module, 'brandName', 'Brand name', false, escapeHTML(documentModel.airport.name || ''), true) +
        '<div class="field" style="margin-top:9px"><label>Logo panel</label><select data-prop="panel"><option value=""' + (module.props.panel !== 'dark' ? ' selected' : '') + '>Light — for colour and dark logos</option><option value="dark"' + (module.props.panel === 'dark' ? ' selected' : '') + '>Dark — for white logos</option></select></div>' +
        '<div class="field" style="margin-top:9px"><label>Airport logo</label><div class="inspector-actions">' +
        '<button data-action="brand-pick" type="button">🖼 Choose from asset library</button>' +
        '<button data-action="brand-upload" type="button">⬆ Upload a logo to the media library…</button>' +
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
        '<div class="inspector-actions" style="margin-top:9px"><button data-action="pick-image" type="button">🖼 Choose from asset library</button></div>' +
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
    const module = selectedModule();
    $('#studioSelectedCode').textContent = familyCodes[documentModel.family];
    $('#studioSelectedLabel').textContent = module ? moduleDefinition(module).label : 'Nothing selected';
    let html = '';
    if (!module) {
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
        '<section class="inspector-section"><h3>Appearance</h3>' +
        '<div class="field"><label>Surface</label><select data-prop="surface"><option value=""' + (!effective.props.surface ? ' selected' : '') + '>Airline / airport theme</option><option value="glass"' + (effective.props.surface === 'glass' ? ' selected' : '') + '>Glass</option><option value="solid"' + (effective.props.surface === 'solid' ? ' selected' : '') + '>Solid</option></select></div>' +
        (propsFields(effective) ? '<div style="margin-top:9px"></div>' + propsFields(effective) : '') + '</section>' +
        '<section class="inspector-section inspector-actions"><button data-action="duplicate">⧉ Duplicate module</button><button data-action="remove" class="is-danger">' + (stateScene ? 'Hide in this state' : 'Remove from this display') + '</button></section>';
    } else if (selectedTab === 'data') {
      const dataView = dataPresentation();
      html = '<section class="inspector-section"><h3>Data binding</h3><div class="field"><label>Source</label><select><option>' + escapeHTML(dataView.label) + '</option></select></div>' +
        '<div class="field" style="margin-top:9px"><label>Airport</label><input value="' + escapeHTML(documentModel.airport.iata + ' · ' + documentModel.airport.siteHost) + '" readonly></div>' +
        '<div class="field" style="margin-top:9px"><label>Access</label><input value="Read only" readonly></div></section>' +
        '<section class="inspector-section"><h3>Live tokens</h3><p style="color:var(--muted);font-size:9px;margin:0 0 8px">Use these in any text property. Click to copy.</p><div class="token-list">' +
        Render.tokenReference().map(function (token) { return '<button class="token-chip" data-token="{' + token + '}">{' + token + '}</button>'; }).join('') + '</div></section>' +
        '<section class="inspector-section"><h3>Connection & fallback</h3><p style="color:var(--muted);font-size:10px;line-height:1.5">' + escapeHTML(dataView.detail) + '</p></section>';
    } else if (selectedTab === 'languages') {
      html = wordsReadiness() + '<section class="inspector-section"><h3>' + documentModel.languages.enabled.length + ' enabled languages</h3><div class="language-grid">' +
        Schema.LANGUAGES.map(function (language) { return '<button class="language-chip ' + (language.code === previewLanguage ? 'is-active' : '') + '" data-language="' + language.code + '">' + language.code.toUpperCase() + '</button>'; }).join('') +
        '</div><div class="switch-row"><span>English fallback</span><i class="switch"></i></div><div class="switch-row"><span>Mirror canvas for RTL</span><i class="switch"></i></div></section>';
    } else {
      html = '<section class="inspector-section"><h3>Motion</h3><div class="field"><label>Entrance</label><select><option>Fade + rise</option><option>Slide</option><option>None</option></select></div><div class="field" style="margin-top:9px"><label>Duration</label><input value="400 ms"></div><div class="switch-row"><span>Reduced-motion fallback</span><i class="switch"></i></div></section>';
    }
    $('#studioInspectorBody').innerHTML = html;
    bindInspector(module);
  }

  function bindInspector(module) {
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
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(token).catch(function () {});
        toast(token + ' copied.');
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
          commitProp(module, input.dataset.prop, wordsWith(effective.props[input.dataset.prop], previewLanguage, input.value.trim()));
          renderCanvas(); renderInspector(); saveDraft();
          return;
        }
        const value = input.type === 'number' ? Number(input.value) : input.value;
        commitProp(module, input.dataset.prop, value);
        renderCanvas(); saveDraft();
      });
    });
    $$('#studioInspectorBody .col-chip').forEach(function (chip) {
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
        renderCanvas(); renderInspector(); saveDraft('Logo added to the media library and placed.');
      });
    });
  }

  function openAssetPicker(onPick, requestedQuery) {
    const query = String(requestedQuery || '').trim().toLowerCase();
    function body() {
      if (!assetManifest || !Array.isArray(assetManifest.items)) return '<div class="section-empty">Loading the asset catalog…</div>';
      const items = assetManifest.items.filter(function (item) {
        if (item.category === 'weather') return false;
        if (!query) return true;
        return [item.name, item.file, item.iata, item.group, item.category].some(function (value) { return String(value || '').toLowerCase().includes(query); });
      }).slice(0, 60);
      const library = (mediaLibrary || []).filter(function (item) {
        if (!query) return true;
        return [item.label, item.category].some(function (value) { return String(value || '').toLowerCase().includes(query); });
      }).slice(0, 30);
      if (!items.length && !library.length) return '<div class="section-empty">No assets match.</div>';
      const tile = function (src, name) {
        return '<button class="picker-item" data-pick-src="' + escapeHTML(src) + '" title="' + escapeHTML(name) + '"><img src="' + escapeHTML(src) + '" loading="lazy" alt=""><small>' + escapeHTML(name) + '</small></button>';
      };
      return (library.length ? '<h3 class="picker-heading">Media library</h3><div class="picker-grid">' + library.map(function (item) { return tile(item.url, item.label || item.category || 'Picture'); }).join('') + '</div><h3 class="picker-heading">Asset library</h3>' : '') +
        '<div class="picker-grid">' + items.map(function (item) { return tile(item.path, item.name); }).join('') + '</div>';
    }
    $('#studioDialogContent').innerHTML = '<h2 class="dialog-title">Asset library</h2><p class="dialog-copy">' +
      (assetManifest && assetManifest._meta ? assetManifest._meta.total + ' approved assets on this site. ' : '') + 'Click one to place it in the image block.</p>' +
      '<label class="asset-search" style="display:block;margin-bottom:12px"><input id="pickerSearch" type="search" value="' + escapeHTML(requestedQuery || '') + '" placeholder="Search logos, backgrounds, advertising…" style="width:100%"></label>' +
      '<div id="pickerBody">' + body() + '</div>';
    if (!$('#studioDialog').open) $('#studioDialog').showModal();
    const search = $('#pickerSearch');
    search.addEventListener('input', function () {
      openAssetPicker(onPick, search.value);
      const next = $('#pickerSearch');
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    });
    $$('[data-pick-src]').forEach(function (button) {
      button.addEventListener('click', function () {
        $('#studioDialog').close();
        onPick(button.dataset.pickSrc);
      });
    });
    if (!assetManifest) {
      fetch('../assets/asset-manifest.json').then(function (response) { return response.json(); }).then(function (manifest) {
        assetManifest = manifest;
        if ($('#pickerBody')) openAssetPicker(onPick, $('#pickerSearch') && $('#pickerSearch').value);
      }).catch(function () { toast('The asset catalog could not be read. Pictures in the media library can still be picked.'); });
    }
    if (!mediaLibrary) {
      mediaLibrary = [];
      api('GET', '/api/media-library').then(function (answer) {
        mediaLibrary = (Array.isArray(answer.data.items) ? answer.data.items : []).filter(function (item) {
          return item && item.type === 'image' && typeof item.url === 'string' && /\.(svg|png|jpe?g|webp|gif)$/i.test(item.url);
        });
        if ($('#pickerBody') && mediaLibrary.length) openAssetPicker(onPick, $('#pickerSearch') && $('#pickerSearch').value);
      });
    }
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
      '<p class="dialog-copy">These flights drive every departures table, token and state rule in this document. On the production site the live feed takes over; this list is yours to test with.</p>' +
      '<div class="flt-head"><span>Flight</span><span>Destination</span><span>Gate</span><span>Time</span><span>Status</span><span></span></div>' +
      '<div class="flt-list" id="fltList">' + current.map(flightEditorRow).join('') + '</div>' +
      '<div class="dialog-actions" style="justify-content:space-between"><span><button class="button button-secondary" id="fltAdd" type="button">＋ Add flight</button> ' +
      '<button class="button button-secondary" id="fltFeed" type="button" title="Clear this list and read the airport feed again">Use the live feed</button></span>' +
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
      saveDraft('Back on the airport feed.');
    });
    $('#fltSave').addEventListener('click', function () {
      documentModel.data.flights = collect();
      $('#studioDialog').close();
      renderCanvas(); renderInspector();
      saveDraft(documentModel.data.flights.length + ' flights on the board.');
    });
  }

  function duplicateModule(module) {
    const copy = Schema.normalizeModule({
      type: module.type,
      enabled: module.enabled,
      order: documentModel.modules.length,
      props: JSON.parse(JSON.stringify(module.props)),
      layout: { x: module.layout.x + 2, y: module.layout.y + 2, w: module.layout.w, h: module.layout.h }
    }, documentModel.family, documentModel.modules.length);
    documentModel.modules.push(copy);
    selectModule(copy.id);
    saveDraft('Module duplicated.');
  }

  function removeModule(module) {
    const stateScene = overrideTargetScene();
    if (stateScene) {
      commitEnabled(module, false);
      renderModulesPane(); renderCanvas(); renderInspector();
      saveDraft('Hidden in “' + stateScene.label + '” only. Remove it in the Default state to delete it everywhere.');
      return;
    }
    documentModel.modules = documentModel.modules.filter(function (item) { return item.id !== module.id; });
    documentModel.scenes.forEach(function (scene) {
      if (scene.overrides) delete scene.overrides[module.id];
    });
    selectedModuleId = documentModel.modules[0] && documentModel.modules[0].id || null;
    renderModulesPane(); renderCanvas(); renderInspector();
    saveDraft('Module removed from this display.');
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

  function addModuleOfType(type) {
    const layout = Schema.moduleLayoutDefaults(documentModel.family, type);
    const occupied = documentModel.modules.some(function (module) { return module.type === type; });
    if (occupied) { layout.x = Math.min(90, layout.x + 4); layout.y = Math.min(90, layout.y + 4); }
    const module = Schema.normalizeModule({ type: type, order: documentModel.modules.length, layout: layout }, documentModel.family, documentModel.modules.length);
    documentModel.modules.push(module);
    selectModule(module.id);
    renderScenes();
    saveDraft('Module added.');
    if (type === 'image') {
      openAssetPicker(function (path) { commitProp(module, 'src', path); renderCanvas(); renderInspector(); saveDraft('Image placed.'); });
    }
  }

  function shiftSelected(direction) {
    const module = selectedModule();
    if (!module) { toast('Select a module first.'); return; }
    const sorted = documentModel.modules.slice().sort(function (a, b) { return a.order - b.order; });
    const index = sorted.indexOf(module);
    const swap = sorted[index + direction];
    if (!swap) return;
    const keep = module.order; module.order = swap.order; swap.order = keep;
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
    const element = $('#studioCanvas .canvas-module[data-module-id="' + pointerState.moduleId + '"]');
    if (!element) return;
    element.style.left = layout.x + '%';
    element.style.top = layout.y + '%';
    element.style.width = layout.w + '%';
    element.style.height = layout.h + '%';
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
    const moduleElement = event.target.closest('.canvas-module');
    if (!moduleElement) {
      if (selectedModuleId) { selectedModuleId = null; renderModulesPane(); renderCanvas(); renderInspector(); }
      return;
    }
    const id = moduleElement.dataset.moduleId;
    const now = Date.now();
    const isDouble = doublePress.id === id && now - doublePress.time < 450 &&
      Math.abs(event.clientX - doublePress.x) < 8 && Math.abs(event.clientY - doublePress.y) < 8;
    doublePress.id = id; doublePress.time = now; doublePress.x = event.clientX; doublePress.y = event.clientY;
    const moduleForDouble = moduleById(id);
    if (isDouble && moduleForDouble) {
      doublePress.time = 0;
      moduleDoubleClick(moduleForDouble, event.target);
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
    const tag = (event.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target.isContentEditable) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
      return;
    }
    const module = selectedModule();
    if (!module) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      duplicateModule(module);
      return;
    }
    const step = event.shiftKey ? 2 : 0.5;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!moves[event.key]) return;
    event.preventDefault();
    leaveAutoForEditing();
    const effective = effectiveModuleById(module.id) || module;
    commitLayout(module, clampLayout({
      x: effective.layout.x + moves[event.key][0],
      y: effective.layout.y + moves[event.key][1],
      w: effective.layout.w,
      h: effective.layout.h
    }, moduleKeepsSafe(module)));
    renderCanvas(); renderInspector();
    saveDraft();
  }

  /* ── Full-screen preview ───────────────────────────────────────────── */

  function openLivePreview() {
    const overlay = document.createElement('div');
    overlay.className = 'studio-preview-overlay';
    const ratio = documentModel.canvas.width / documentModel.canvas.height;
    overlay.innerHTML = '<div class="studio-preview-frame" style="aspect-ratio:' + documentModel.canvas.width + ' / ' + documentModel.canvas.height +
      ';--canvas-w:' + documentModel.canvas.width + ';width:min(94vw, calc(88vh * ' + ratio.toFixed(4) + '))" data-direction="' + renderContext().direction + '"></div>' +
      '<p>Protected preview · ' + escapeHTML(documentModel.airport.iata) + ' · ' + escapeHTML(dataPresentation().label) + ' — press Esc or click to close</p>';
    overlay.firstChild.innerHTML = Render.canvasHTML(documentModel, renderContext({ editing: false, selectedId: null, showGrid: false, showSafe: false }));
    function close() {
      overlay.remove();
      document.removeEventListener('keydown', onEscape);
    }
    function onEscape(event) { if (event.key === 'Escape') close(); }
    overlay.addEventListener('click', close);
    document.addEventListener('keydown', onEscape);
    document.body.appendChild(overlay);
    Render.fitText(overlay.firstChild);
  }

  /* ── Sections, dialogs, publish (workspaces) ───────────────────────── */

  function render() {
    $('#studioName').value = documentModel.name;
    $('#studioFamilyTitle').textContent = familyTitles[documentModel.family];
    $('#studioFormat').textContent = documentModel.canvas.width + ' × ' + documentModel.canvas.height;
    $('#studioSiteStatus').textContent = documentModel.languages.enabled.length + ' languages · ' + documentModel.airport.iata + ' · ' + documentModel.airport.siteHost;
    updateDataStatus();
    renderFamilies(); renderModulesPane(); renderScenes(); renderCanvas(); renderInspector();
  }

  function closeSection() {
    $('.studio-workspace').classList.remove('has-section');
    $('#studioSectionView').hidden = true;
    $('#studioSectionView').innerHTML = '';
    $$('.rail-item').forEach(function (item) { item.classList.toggle('is-active', item.dataset.section === 'studio'); });
  }

  function openSection(section) {
    if (section === 'studio') { closeSection(); return; }
    if (section === 'templates') { renderTemplateWorkspace('all'); return; }
    if (section === 'assets') { renderAssetWorkspace('brand'); return; }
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
    documentModel = wordsToMaps(next);
    selectedModuleId = documentModel.modules[0] && documentModel.modules[0].id || null;
    selectedScene = 'default';
    stateMode = 'manual';
    previewLanguage = documentModel.languages.primary;
    historyUndo = []; historyRedo = []; historySnapshot = documentSnapshot(); updateHistoryButtons();
    persistDraft();
    closeSection();
    render();
    updateSaveState();
    if (message) toast(message);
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
          (release ? '<a class="player-link" href="player.html?ap=' + encodeURIComponent(iata) + '&design=' + encodeURIComponent(entry.id) + '" target="_blank" rel="noopener">▶ Play</a>' : '') +
          (!saved && cloud.canChange ? '<button class="assign" data-save-document="' + escapeHTML(entry.id) + '">Save to the airport</button>' : '') +
          '<button class="assign" data-open-document="' + escapeHTML(entry.id) + '"' + (current ? ' disabled title="Already open"' : '') + '>Open</button>' +
          '<button data-copy-document="' + escapeHTML(entry.id) + '">Duplicate</button>' +
          (saved && !cloud.canChange ? '' : '<button data-delete-document="' + escapeHTML(entry.id) + '"' + (current ? ' disabled title="Close it first by opening another document"' : '') + '>Delete</button>') +
          '</span></div>';
      }).join('') + '</div>' : '<div class="section-empty" style="margin-bottom:22px">No saved documents for this filter yet — start from a starter below.</div>') +
      '<h2 style="margin:0 0 12px;font-size:16px">Starters</h2>' +
      '<div class="template-grid">' + starters.map(function (template) { return '<article class="template-card"><div class="template-preview" style="--template-accent:' + template.accent + '"><div class="template-preview-top"><span>' + Schema.DISPLAY_FAMILIES[template.family].label.toUpperCase() + '</span><span>' + documentModel.airport.iata + '</span></div><h3>' + escapeHTML(template.name.toUpperCase()) + '</h3><div class="template-preview-modules"><i></i><i></i><i></i><i></i></div></div><div class="template-info"><h2>' + escapeHTML(template.name) + '</h2><p>' + escapeHTML(template.format + ' · ' + template.description) + '</p><div class="template-meta"><span>Creates a new document</span><button data-use-template="' + template.id + '">Use starter →</button></div></div></article>'; }).join('') + '</div>';
    view.hidden = false; $('.studio-workspace').classList.add('has-section');
    $('#sectionBack').addEventListener('click', closeSection);
    bindCloudNotice(function () { renderTemplateWorkspace(selected); });
    $('#newTemplate').addEventListener('click', function () {
      const created = Schema.newDocument({ airport: airportContext, family: 'fids', name: documentModel.airport.iata + ' Untitled display' });
      createdHere[created.id] = true;
      adoptDocument(created, 'New display created.');
      saveDraft();
    });
    $$('[data-template-filter]').forEach(function (button) { button.addEventListener('click', function () { renderTemplateWorkspace(button.dataset.templateFilter); }); });
    $$('[data-use-template]').forEach(function (button) { button.addEventListener('click', function () {
      const template = templateCatalog.find(function (item) { return item.id === button.dataset.useTemplate; });
      if (!template) return;
      const blank = template.id === 'blank';
      const created = Schema.newDocument({ airport: airportContext, family: template.family, blank: blank, name: blank ? documentModel.airport.iata + ' Blank display' : template.name.replace('YQM', documentModel.airport.iata) });
      createdHere[created.id] = true;
      adoptDocument(created, blank ? 'Blank canvas ready — press ＋ to start building.' : 'Starter copied into a new document.');
      saveDraft();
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
        copy.id = 'doc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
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

  function assetCategories(meta, selected) {
    const labels = { brand: 'Brand kits', airline: 'Airline logos', background: 'Backgrounds', ad: 'Advertisements', hotel: 'Hotel media', livery: 'Liveries', symbol: 'Symbols', weather: 'Weather' };
    return Object.keys(labels).map(function (category) { return '<button data-asset-category="' + category + '" class="' + (category === selected ? 'is-active' : '') + '">' + labels[category] + '<span>' + ((meta.by_category && meta.by_category[category]) || 0) + '</span></button>'; }).join('');
  }

  function renderAssetWorkspace(category, requestedPage, requestedQuery) {
    const selected = category || 'brand';
    const page = Math.max(1, Number(requestedPage) || 1);
    const query = String(requestedQuery || '').trim();
    const normalizedQuery = query.toLowerCase();
    const view = $('#studioSectionView');
    const meta = assetManifest && assetManifest._meta || { total: 2521, by_category: { brand: 2, airline: 1326, background: 103, ad: 10, hotel: 884, livery: 96, symbol: 4, weather: 83 } };
    const categoryItems = assetManifest && assetManifest.items ? assetManifest.items.filter(function (item) { return item.category === selected; }) : [];
    const filteredItems = normalizedQuery ? categoryItems.filter(function (item) {
      return [item.name, item.file, item.iata, item.group, item.subcategory].some(function (value) { return String(value || '').toLowerCase().includes(normalizedQuery); });
    }) : categoryItems;
    const totalPages = Math.max(1, Math.ceil(filteredItems.length / ASSET_PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const firstIndex = (currentPage - 1) * ASSET_PAGE_SIZE;
    const items = filteredItems.slice(firstIndex, firstIndex + ASSET_PAGE_SIZE);
    const searchTools = '<form class="asset-toolbar" id="assetSearchForm"><label class="asset-search"><span>Search this category</span><input id="assetSearch" type="search" value="' + escapeHTML(query) + '" placeholder="Name, airline code or group"></label><button class="section-button" type="submit">Search</button>' + (query ? '<button class="section-button" id="assetClear" type="button">Clear</button>' : '') + '<small>' + (filteredItems.length ? 'Showing ' + (firstIndex + 1) + '–' + (firstIndex + items.length) + ' of ' + filteredItems.length : '0 matches') + '</small></form>';
    const assetCards = items.length ? '<div class="asset-browser">' + items.map(function (item) { return '<article class="asset-item" title="' + escapeHTML(item.path) + '"><img src="' + escapeHTML(item.path + '?v=2') + '" alt="' + escapeHTML(item.name) + '" loading="lazy"><small>' + escapeHTML(item.name) + '</small></article>'; }).join('') + '</div>' : '<div class="section-empty">' + (assetManifest ? 'No assets match this search.' : 'Loading the Orion asset catalog…') + '</div>';
    const pagination = filteredItems.length > ASSET_PAGE_SIZE ? '<nav class="asset-pagination" aria-label="Asset pages"><button class="section-button" id="assetPrevious" ' + (currentPage === 1 ? 'disabled' : '') + '>← Previous</button><span>Page ' + currentPage + ' of ' + totalPages + '</span><button class="section-button" id="assetNext" ' + (currentPage === totalPages ? 'disabled' : '') + '>Next →</button></nav>' : '';
    const brandPanels = selected === 'brand' ? '<div class="asset-content"><section class="asset-panel"><h2>Approved logos</h2><div class="logo-grid"><div class="logo-tile"><div><div class="logo-mark"></div><small>PRIMARY / DARK</small></div></div><div class="logo-tile light"><div><div class="logo-mark"></div><small>PRIMARY / LIGHT</small></div></div><div class="logo-tile"><div><div class="logo-mark"></div><small>AIRPORT MARK</small></div></div></div></section><div class="brand-grid"><section class="asset-panel"><h2>Brand colours</h2><div class="colour-row"><div class="colour-swatch" style="background:#071321">Night</div><div class="colour-swatch yellow" style="background:#f9c20b">Orbit</div><div class="colour-swatch" style="background:#2f8df4">Flight</div><div class="colour-swatch" style="background:#24c9a0">Operational</div></div></section><section class="asset-panel"><h2>Typography</h2><div class="font-sample">SF Pro</div><p>Primary Studio and display family</p></section><section class="asset-panel"><h2>Airport scope</h2><div class="font-sample">' + escapeHTML(documentModel.airport.iata) + '</div><p>' + escapeHTML(documentModel.airport.siteHost) + '</p></section></div></div>' : '<section class="asset-panel"><h2>' + escapeHTML(selected.charAt(0).toUpperCase() + selected.slice(1)) + ' assets</h2>' + searchTools + assetCards + pagination + '</section>';
    view.innerHTML = sectionShell('Assets & Brand', 'Approved logos, fonts, colours, advertising and weather resources for ' + documentModel.airport.iata + '.', '<button class="section-button primary" id="uploadAsset">＋ Upload assets</button>') +
      '<div class="section-stats"><div class="section-stat"><small>Catalogued assets</small><strong>' + meta.total + '</strong></div><div class="section-stat"><small>Weather</small><strong>' + (meta.by_category.weather || 0) + '</strong></div><div class="section-stat"><small>Airline assets</small><strong>' + (meta.by_category.airline || 0) + '</strong></div><div class="section-stat"><small>Validation</small><strong style="color:#0e9f79">Passed</strong></div></div>' +
      '<div class="assets-layout"><aside class="asset-categories">' + assetCategories(meta, selected) + '</aside><div>' + brandPanels + '</div></div>';
    view.hidden = false; $('.studio-workspace').classList.add('has-section');
    $('#sectionBack').addEventListener('click', closeSection);
    $('#uploadAsset').addEventListener('click', function () { toast('Uploads will connect to the airport media service in the publishing phase.'); });
    $$('[data-asset-category]').forEach(function (button) { button.addEventListener('click', function () { renderAssetWorkspace(button.dataset.assetCategory, 1, ''); }); });
    if (selected !== 'brand') {
      $('#assetSearchForm').addEventListener('submit', function (event) { event.preventDefault(); renderAssetWorkspace(selected, 1, $('#assetSearch').value); });
      if ($('#assetClear')) $('#assetClear').addEventListener('click', function () { renderAssetWorkspace(selected, 1, ''); });
      if ($('#assetPrevious')) $('#assetPrevious').addEventListener('click', function () { renderAssetWorkspace(selected, currentPage - 1, query); });
      if ($('#assetNext')) $('#assetNext').addEventListener('click', function () { renderAssetWorkspace(selected, currentPage + 1, query); });
    }
    if (!assetManifest) fetch('../assets/asset-manifest.json').then(function (response) { return response.json(); }).then(function (manifest) { assetManifest = manifest; renderAssetWorkspace(selected, currentPage, query); }).catch(function () { toast('The asset catalog is unavailable in this local file view.'); });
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
  // pasted into the design. A design goes on a TV with every word a
  // passenger reads in all nine board languages, or not at all.
  const API = 'https://fids-proxy.n-leblanc1984.workers.dev';
  const OFFERED_KEY = 'orion_studio_offered:v1';
  const SAVE_DELAY_MS = 1500;
  const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
  // the sign-in of the boards (js/auth.js declares it as a page-wide const)
  const Sign = (function () { try { return typeof Auth === 'object' && Auth ? Auth : null; } catch (error) { return null; } })();
  const cloud = { signedIn: false, who: '', role: '', canChange: false, loaded: false, failed: '', docs: {}, saving: false, error: '', screens: null, screensError: '' };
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
   * word is listed once, under the state it is written in ('' for the design).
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
          const have = value && typeof value === 'object' ? value : {};
          const missing = NINE.filter(function (code) { return !have[code]; });
          const english = String(have.en || '').replace(/\{[a-z.]+\}/gi, '');
          if (/\p{Ll}{3,}/u.test(english)) ['ja', 'zh', 'ar'].forEach(function (code) { if (have[code] && have[code] === have.en && missing.indexOf(code) === -1) missing.push(code); });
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
    const attrs = ' data-prop="' + key + '" lang="' + lang + '" dir="' + meta.direction + '" placeholder="' + (placeholder || '') + '"';
    const input = multiline ? '<textarea' + attrs + '>' + shown + '</textarea>' : '<input' + attrs + ' value="' + shown + '">';
    const strip = '<div class="word-langs" role="group" aria-label="' + escapeHTML(label) + ' in each language">' + Schema.LANGUAGES.map(function (item) {
      const done = !!wordIn(value, item.code);
      return '<button type="button" class="word-lang' + (done ? ' is-done' : '') + (item.code === lang ? ' is-active' : '') + '" data-word-lang="' + item.code + '" title="' + escapeHTML(item.label) + (done ? '' : ' · missing') + '">' + item.code.toUpperCase() + '</button>';
    }).join('') + '</div>';
    return '<div class="field"' + (spaced ? ' style="margin-top:9px"' : '') + '><label>' + escapeHTML(label) + ' · ' + escapeHTML(meta.label) + '</label>' + input + strip + '</div>';
  }

  function moduleName(id) {
    const module = documentModel.modules.find(function (item) { return item.id === id; });
    return module ? moduleDefinition(module).label : id;
  }

  /** The Lang tab: what is still missing before a TV can play the design. */
  function wordsReadiness() {
    const missing = missingWords(documentModel);
    if (!missing.length) return '<section class="inspector-section"><h3>Words in nine languages</h3><p class="words-ready">● Every word a passenger reads is there in all nine languages.</p></section>';
    return '<section class="inspector-section"><h3>Words still missing</h3><p style="color:var(--muted);font-size:10px;line-height:1.5;margin:0 0 8px">A design goes on a TV with every word a passenger reads in all nine languages. Click one to fill it in.</p><div class="words-missing">' +
      missing.map(function (item) {
        const scene = item.scene ? ' (' + escapeHTML((documentModel.scenes.find(function (entry) { return entry.id === item.scene; }) || { label: item.scene }).label) + ')' : '';
        const what = item.prop === 'src' ? 'no picture chosen' : escapeHTML(item.prop) + ': ' + item.missing.map(function (code) { return code.toUpperCase(); }).join(' ');
        return '<button type="button" data-fix-word="' + escapeHTML(item.module) + '|' + (item.prop === 'src' ? '' : item.missing[0]) + '|' + escapeHTML(item.scene) + '"><b>' + escapeHTML(moduleName(item.module)) + scene + '</b><span>' + what + '</span></button>';
      }).join('') + '</div></section>';
  }

  /** A picture to the media library (an Admin): its address, or '' with the reason said. */
  function uploadPicture(file, label) {
    if (!cloud.signedIn) { toast('Sign in first: pictures go to the media library, and a design keeps only their address.'); return Promise.resolve(''); }
    if (cloud.role !== 'admin') {
      toast('Only an Admin can add a picture to the media library. Ask an Admin to upload it, then choose it from the asset library.');
      return Promise.resolve('');
    }
    const type = file.type || 'image/png';
    if (!/^image\/(png|jpeg|svg\+xml|webp|gif)$/.test(type)) { toast('A logo is a PNG, JPEG, SVG, WebP or GIF picture.'); return Promise.resolve(''); }
    return api('POST', '/api/media-library/upload?category=airport-logo&label=' + encodeURIComponent(label), file, type).then(function (answer) {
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
      cloud.error = 'The logo of this design is pasted into it, and the airport keeps pictures in the media library. Choose a logo from the asset library, or remove it, then it saves.';
      return Promise.resolve(false);
    }
    const match = /^data:([^;,]+)(;base64)?,(.*)$/i.exec(doc.brand.logo);
    if (!match) { cloud.error = 'The pasted logo cannot be read. Choose a logo from the asset library.'; return Promise.resolve(false); }
    let bytes;
    try {
      const text = match[2] ? atob(match[3]) : decodeURIComponent(match[3]);
      bytes = new Uint8Array(text.length);
      for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index);
    } catch (error) { cloud.error = 'The pasted logo cannot be read. Choose a logo from the asset library.'; return Promise.resolve(false); }
    const file = new Blob([bytes], { type: match[1] });
    return uploadPicture(file, doc.airport.iata + ' logo').then(function (address) {
      if (!address) return false;
      doc.brand.logo = address;
      if (doc === documentModel) { persistDraft(); renderCanvas(); }
      toast('The pasted logo is in the media library now; the design keeps its address.');
      return true;
    });
  }

  // A design ready for the server: a pasted logo moved to the media library
  // first, and no picture pasted anywhere else.
  function readyForCloud(model) {
    return movePastedLogo(model).then(function (moved) {
      if (!moved) { updateSaveState(); renderCloudChip(); return false; }
      if (pastedPicture(model)) { cloud.error = 'An image block has a picture pasted into it. Choose it from the asset library instead.'; updateSaveState(); return false; }
      return true;
    });
  }

  function cloudSave(doc) {
    const model = doc || documentModel;
    const iata = model.airport.iata;
    if (!cloud.canChange) return Promise.resolve(false);
    return readyForCloud(model).then(function (ready) {
      if (!ready) return false;
      cloud.saving = true; renderCloudChip();
      return api('PUT', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(model.id), { document: model }).then(function (answer) {
        cloud.saving = false;
        if (answer.status !== 200) {
          cloud.error = cloudRefusal(answer, 'Not saved for ' + iata);
          updateSaveState(); renderCloudChip();
          return false;
        }
        cloud.error = '';
        cloud.docs[model.id] = { id: model.id, name: model.name, family: model.family, updatedAt: Number(answer.data.updatedAt) || Date.now(), published: answer.data.published || null };
        markSynced(model, answer.data.updatedAt);
        adoptZone(model, answer.data.document);
        delete createdHere[model.id];
        updateSaveState(); renderCloudChip();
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
    if (!cloud.docs[documentModel.id] && !createdHere[documentModel.id]) return;
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(function () { cloudSave(documentModel); }, SAVE_DELAY_MS);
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
      cloud.loaded = true; cloud.canChange = false; cloud.docs = {}; cloud.who = ''; cloud.role = ''; cloud.screens = null;
      updateSaveState(); renderCloudChip();
      return Promise.resolve();
    }
    const iata = documentModel.airport.iata;
    return Promise.all([api('GET', '/api/me'), api('GET', '/api/studio/designs/' + encodeURIComponent(iata))]).then(function (answers) {
      const me = answers[0], list = answers[1];
      if (me.status === 401 || list.status === 401) {
        if (Sign) Sign.logout();
        cloud.signedIn = false; cloud.canChange = false; cloud.docs = {};
        toast('The sign-in has ended. Sign in again to save for the airport.');
      } else if (list.status !== 200) {
        cloud.failed = cloudRefusal(list, 'The designs of ' + iata + ' could not be read');
      } else {
        cloud.failed = '';
        cloud.who = me.data.displayName || me.data.username || '';
        cloud.role = me.data.role || '';
        cloud.docs = list.data.docs || {};
        cloud.canChange = !!list.data.canChange;
        // the TVs of the airport, for what plays where (Publish, Displays)
        if (cloud.canChange) loadScreensList();
      }
      cloud.loaded = true;
      updateSaveState(); renderCloudChip();
      if (cloud.signedIn && !cloud.failed) return settleOpenDocument().then(offerLocalOnce);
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
  }

  // The design open in this browser, against the airport copy: a User looks
  // at the airport copy; when the airport copy is still the one this browser
  // last sent or took, the draft here is the newer, and is sent; when it
  // changed since (saved from another computer), it replaces the draft. A
  // draft this browser never sent nor took is weighed by its time, as before.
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
    $('#studioDialogContent').innerHTML = '<h2 class="dialog-title">Sign in</h2><p class="dialog-copy">With the account of the boards and the settings page. An Admin, or a Manager of ' + escapeHTML(iata) + ', saves and publishes designs for ' + escapeHTML(iata) + '; a User opens and looks.</p>' +
      '<div class="field"><label for="studioUser">Name</label><input id="studioUser" autocomplete="username"></div>' +
      '<div class="field" style="margin-top:9px"><label for="studioPass">Password</label><input id="studioPass" type="password" autocomplete="current-password"></div>' +
      '<p class="dialog-copy" id="studioSignInLine" role="status"></p><div class="dialog-actions"><button class="button button-secondary" value="close">Cancel</button><button class="button button-primary" type="button" id="studioSignInGo">Sign in</button></div>';
    if (!$('#studioDialog').open) $('#studioDialog').showModal();
    const go = function () {
      if (!Sign) { $('#studioSignInLine').textContent = 'Sign-in could not load. Reload the page.'; return; }
      $('#studioSignInLine').textContent = 'Signing in…';
      Sign.login($('#studioUser').value.trim(), $('#studioPass').value).then(function (result) {
        if (!result || !result.success) { $('#studioSignInLine').textContent = (result && result.error) || 'Not signed in.'; return; }
        $('#studioDialog').close();
        refreshCloud().then(function () { toast(cloud.canChange ? 'Signed in. Designs save for ' + iata + '.' : 'Signed in. You can open and look at the designs of ' + iata + '.'); });
      });
    };
    $('#studioSignInGo').addEventListener('click', go);
    $('#studioPass').addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); go(); } });
    $('#studioUser').focus();
  }

  function renderCloudChip() {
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
      : missing.length ? 'Not yet: every word a passenger reads needs all nine languages (and every image block a picture). What is missing is listed below.'
      : pasted ? 'Not yet: ' + pasted + ' is a picture pasted into the design. Choose it from the asset library or the media library.'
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
      ['Languages', documentModel.languages.enabled.length + ' taking turns'],
      ['Words in nine languages', missing.length ? missing.length + ' to fill in' : 'All there'],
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
    if (!cloud.canChange) return Promise.resolve(false);
    return readyForCloud(model).then(function (ready) {
      if (!ready) { toast(cloud.error || 'Not saved for ' + iata + '.'); return false; }
      cloud.saving = true; renderCloudChip();
      return api('POST', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(id) + '/publish', { document: model }).then(function (answer) {
        cloud.saving = false;
        const kept = answer.status === 200 || answer.status === 422;
        if (kept) {
          // the working copy is saved for the airport either way
          cloud.error = '';
          cloud.docs[id] = Object.assign({}, cloud.docs[id], { id: id, name: model.name, family: model.family, updatedAt: Number(answer.data.updatedAt) || Date.now() });
          markSynced(model, answer.data.updatedAt);
          adoptZone(model, answer.data.document);
          delete createdHere[id];
        }
        if (answer.status === 422 && Array.isArray(answer.data.missing)) {
          updateSaveState(); renderCloudChip();
          toast('Not published: ' + answer.data.missing.length + ' word' + (answer.data.missing.length === 1 ? '' : 's') + ' still to fill in. See the Lang tab.');
          return false;
        }
        if (!kept) {
          cloud.error = cloudRefusal(answer, 'Not published');
          updateSaveState(); renderCloudChip();
          toast(cloud.error);
          return false;
        }
        cloud.docs[id].published = { version: answer.data.version, publishedAt: answer.data.publishedAt };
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
    else if (!saved) label = cloud.canChange ? (createdHere[documentModel.id] ? 'Saving for ' + iata + '…' : 'Only in this browser · Templates to save it') : 'Look only';
    else label = 'Saved for ' + iata + (saved.published ? ' · v' + saved.published.version + ' published' : ' · not published');
    if (cloud.saving) label = 'Saving for ' + iata + '…';
    if (cloud.error) label += ' · not saved';
    const node = $('#studioSaveState');
    node.textContent = label + (suffix ? ' · ' + suffix : '');
    node.title = cloud.error || '';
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

  const BOARD_WORDS = { fids: 'Departures and arrivals', gids: 'Gate', bids: 'Baggage' };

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
        const screen = all[code] || {};
        return { code: code, name: String(screen.name || code), airport: String(screen.airport || ''), board: String(screen.board || ''), gate: String(screen.gate || ''), belt: String(screen.belt || ''), design: String(screen.design || '') };
      }).sort(function (a, b) { return a.name.localeCompare(b.name, 'en', { numeric: true }); });
      return cloud.screens;
    });
  }

  function designOptions(board, current) {
    const options = [['', 'Normal board']];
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
        const options = designOptions(screen.board, screen.design);
        const chosen = cloud.docs[screen.design];
        const select = '<select data-screen-design="' + escapeHTML(screen.code) + '" aria-label="Design of ' + escapeHTML(screen.name) + '"' + (cloud.canChange ? '' : ' disabled') + '>' +
          options.map(function (option) { return '<option value="' + escapeHTML(option[0]) + '"' + (option[0] === screen.design ? ' selected' : '') + '>' + escapeHTML(option[1]) + '</option>'; }).join('') + '</select>';
        return '<div class="display-row"><div><h3>' + escapeHTML(screen.name) + '</h3><small>Code ' + escapeHTML(screen.code) + ' · ' + escapeHTML(where) + '</small></div>' +
          '<span class="display-meta">' + (screen.design ? 'Plays ' + escapeHTML(chosen ? chosen.name : screen.design) : 'Its normal board') + '</span>' +
          '<span class="family-chip">' + escapeHTML((Schema.DISPLAY_FAMILIES[screen.board] || { label: screen.board }).label) + '</span>' +
          (screen.design ? '<span class="status-chip is-online"><i></i>Studio design</span>' : '<span class="status-chip is-legacy"><i></i>Normal board</span>') +
          '<span class="display-actions"><label class="design-pick">Design ' + select + '</label>' +
          (screen.design ? '<a class="player-link" href="player.html?ap=' + encodeURIComponent(iata) + '&design=' + encodeURIComponent(screen.design) + '" target="_blank" rel="noopener">▶ Look</a>' : '') +
          '</span></div>';
      }).join('');
      view.innerHTML = sectionShell('Displays', 'The TVs of ' + iata + ' in the Screens list, and what each one plays. A TV takes a new Design within about a minute.', '<button class="section-button" id="displaysRefresh">↻ Refresh</button>') +
        cloudNotice() +
        '<div class="section-stats"><div class="section-stat"><small>TVs at ' + escapeHTML(iata) + '</small><strong>' + screens.length + '</strong></div><div class="section-stat"><small>Playing a Studio design</small><strong>' + playing + '</strong></div><div class="section-stat"><small>Normal board</small><strong>' + (screens.length - playing) + '</strong></div><div class="section-stat"><small>Published designs</small><strong>' + Object.keys(cloud.docs).filter(function (id) { return cloud.docs[id].published; }).length + '</strong></div></div>' +
        (note ? '<div class="section-empty">' + escapeHTML(note) + '</div>' : screens.length ? '<div class="display-table">' + rows + '</div>' :
          '<div class="section-empty">No TV of ' + escapeHTML(iata) + ' is in the Screens list yet. A TV is added on the settings page, Screens, with the code it shows.</div>') +
        '<div class="section-note">● A TV whose Design is a Studio design plays its published version and follows any new one. Normal board sends it back. TVs are added, named and removed on the settings page (Screens), where the same Design choice is.</div>';
      view.hidden = false; $('.studio-workspace').classList.add('has-section');
      $('#sectionBack').addEventListener('click', closeSection);
      bindCloudNotice(renderDisplaysWorkspace);
      $('#displaysRefresh').addEventListener('click', function () { refreshCloud().then(renderDisplaysWorkspace); });
      $$('[data-screen-design]').forEach(function (select) {
        select.addEventListener('change', function () {
          const screen = (cloud.screens || []).find(function (item) { return item.code === select.dataset.screenDesign; });
          if (!screen) return;
          select.disabled = true;
          const body = { name: screen.name, airport: screen.airport, board: screen.board, gate: screen.gate, design: select.value || null };
          api('PUT', '/api/screens/' + encodeURIComponent(screen.code), body).then(function (answer) {
            if (answer.status !== 200) { toast(cloudRefusal(answer, 'Not changed')); renderDisplaysWorkspace(); return; }
            screen.design = String(answer.data.screen && answer.data.screen.design || '');
            draw('');
            toast(screen.name + (screen.design ? ' plays “' + (cloud.docs[screen.design] || { name: screen.design }).name + '”' : ' shows its normal board') + ' within about a minute.');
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
    view.innerHTML = sectionShell('Live operations', 'What the ' + documentModel.airport.iata + ' site is doing right now — read only, without touching the live renderer.', '<button class="section-button" id="liveRefresh">↻ Refresh feeds</button>') +
      '<div class="section-stats"><div class="section-stat"><small>Flight feed</small><strong>' + escapeHTML(dataView.label) + '</strong></div><div class="section-stat"><small>Departure rows</small><strong>' + baseRows('departures').length + '</strong></div><div class="section-stat"><small>Arrival rows</small><strong>' + baseRows('arrivals').length + '</strong></div><div class="section-stat"><small>TVs playing a design</small><strong>' + playing.length + '</strong></div></div>' +
      '<div class="live-grid"><section class="live-panel"><h2>Data feeds</h2><div class="live-list">' +
      '<div><span>Flight source</span><strong>' + escapeHTML(dataHealth.source || 'preview') + '</strong></div>' +
      '<div><span>Last check</span><strong>' + escapeHTML(checkedAt) + '</strong></div>' +
      '<div><span>Access</span><strong>Read only</strong></div>' +
      '<div><span>Weather</span><strong>' + (weatherNow ? escapeHTML((weatherNow.temperature != null ? weatherNow.temperature + '°' + (weatherNow.unit || 'C') + ' · ' : '') + (weatherNow.condition || 'Preview')) : 'Not connected') + '</strong></div>' +
      (dataHealth.reason ? '<div><span>Last error</span><strong>' + escapeHTML(dataHealth.reason) + '</strong></div>' : '') +
      '</div><p style="margin:12px 0 0;color:#667085;font-size:11px;line-height:1.5">' + escapeHTML(dataView.detail) + '</p></section>' +
      '<section class="live-panel"><h2>TVs</h2><div class="live-list">' + (screens.length ? screens.map(function (screen) {
        return '<div><span>' + escapeHTML(screen.name) + '</span><strong>' + (screen.design ? 'Design: ' + escapeHTML((cloud.docs[screen.design] || { name: screen.design }).name) : 'Normal board') + '</strong></div>';
      }).join('') : '<div><span>' + escapeHTML(cloud.screens ? 'No TV in the Screens list' : 'Open Displays to read the TVs') + '</span><strong></strong></div>') + '</div></section></div>';
    view.hidden = false; $('.studio-workspace').classList.add('has-section');
    $('#sectionBack').addEventListener('click', closeSection);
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
        : 'A state is its own design over the same modules. Give it a rule and the display switches to it automatically in Auto; operators can always force it manually.') + '</p>' +
      '<div class="field"><label>State name</label><input id="sceneName" maxlength="40" value="' + escapeHTML(editing ? editing.label : '') + '"' + (isDefault ? ' disabled' : '') + ' placeholder="Weather hold"></div>' +
      (isDefault ? '' :
        '<div class="field" style="margin-top:10px"><label>Switches on</label><select id="sceneRuleKind">' +
        '<option value="none"' + (rule.kind === 'none' ? ' selected' : '') + '>Manual only — an operator picks it</option>' +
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
    const node = $('#studioToast'); node.textContent = message; node.classList.add('is-visible');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { node.classList.remove('is-visible'); }, 2600);
  }

  function escapeHTML(value) {
    return Render.escapeHTML(value);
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
  $('#studioCreateModule').addEventListener('click', function () { showDialog('Create a module', 'A module packages reusable blocks, data requirements, operational states and fallback behaviour. Custom module contracts arrive with the publishing phase — add from the family palette meanwhile.', [['Family', Schema.DISPLAY_FAMILIES[documentModel.family].label], ['Data contract', 'Required'], ['Fallback state', 'Required'], ['Languages', documentModel.languages.enabled.length + ' available']]); });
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
  window.addEventListener('resize', updateZoomLabel);
  // what was fitted before the fonts came in is fitted again with them: the
  // canvas, the state thumbnails and an open full-screen preview, as each
  // font arrives (the player does the same, studio-player.js)
  const refitAll = function () {
    Render.fitText($('#studioCanvas'));
    $$('#studioScenes .scene-thumb').forEach(function (thumb) { Render.fitText(thumb); });
    $$('.studio-preview-frame').forEach(function (frame) { Render.fitText(frame); });
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refitAll);
  if (document.fonts && typeof document.fonts.addEventListener === 'function') document.fonts.addEventListener('loadingdone', refitAll);
  window.addEventListener('beforeunload', function () { saveDraft(); });
  clockTimer = setInterval(function () {
    if (pointerState.mode) return;
    renderCanvas();
    renderScenes();
  }, 30000);
  // v24238 — a table's next page or an ad's next picture, as on the TV,
  // drawn when it changes (Render.turnOf), not on every tick
  let turnsShown = '';
  setInterval(function () {
    if (pointerState.mode) return;
    const modules = Render.effectiveModules(documentModel, stateMode === 'auto' ? activeSceneId() : selectedScene);
    const context = { family: documentModel.family, rows: { departures: baseRows('departures'), arrivals: baseRows('arrivals') }, nowMs: Date.now() };
    const turns = modules.map(function (module) { return Render.turnOf(module, context); }).join('|');
    if (turns === turnsShown) return;
    turnsShown = turns;
    renderCanvas();
  }, 2000);
  render();
  historySnapshot = documentSnapshot();
  updateSaveState();

  // v24237 — signed in with the account of the boards (js/auth.js): the
  // designs of the airport are read, and saved there as they are edited
  if (Sign) Sign.init(function () {});
  $('#studioCloud').addEventListener('click', function () {
    if (!cloud.signedIn) { signInDialog(); return; }
    if (!window.confirm('Sign out of the Studio? What is saved for the airport stays; new changes stay in this browser until you sign in again.')) return;
    Sign.logout();
    refreshCloud().then(function () { toast('Signed out. Changes stay in this browser.'); });
  });
  refreshCloud();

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
