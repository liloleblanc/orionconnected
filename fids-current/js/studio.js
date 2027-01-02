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
  const Hours = window.OrionScreenHours;
  const Templates = window.OrionStudioTemplates;
  const Apart = window.OrionStudioApart;
  if (!Schema || !Boards || !Airports || !StudioData || !Render || !Templates) throw new Error('Airport Display Studio dependencies did not load.');
  // v24042 — the Studio's canvas is a preview, an example of a screen: its
  // clock reads 10:10 (BoardStrings.clockNow, the watch-advert convention).
  // The scene rules still run on the real minutes. ?clock=live shows the time.
  try { if (window.BoardStrings) window.BoardStrings.setDemoClock(true); } catch (e) {}

  const $ = function (selector, parent) { return (parent || document).querySelector(selector); };
  const $$ = function (selector, parent) { return Array.from((parent || document).querySelectorAll(selector)); };
  // the red screen of the start page: the words of the boards' own emergency
  // screen, whole in nine languages, on a design like every other
  function emergencyDocument(name) {
    const created = Schema.newDocument({ airport: airportContext, family: 'fids', blank: true, name: name });
    const lines = [['emergencyTitle', 4.2, '#ffd7d8', 14, 14], ['followStaff', 6.4, '#ffffff', 32, 34], ['', 2.6, '#ffd7d8', 74, 10]];
    created.canvas.background = '#7f1114';
    created.modules = lines.map(function (line, index) {
      const words = {};
      NINE.forEach(function (code) { words[code] = line[0] ? window.BoardStrings.bs(line[0], code) : '{airport.name}'; });
      return Schema.normalizeModule({ type: 'text', order: index, props: { text: words, size: line[1], weight: 900, color: line[2], align: 'center' }, layout: { x: 5, y: line[3], w: 90, h: line[4] } }, created.family, index);
    });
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
  // what the second editor of older versions kept in this browser: it is gone,
  // and a step picked there would make the parts jump
  try { ['orion_studio_view:v1', 'orion_studio_snap:v1'].forEach(function (key) { localStorage.removeItem(key); }); } catch (error) {}
  // example flights: the TV shows the real ones
  const dataAdapter = StudioData.choose({ mode: 'preview', airport: airportContext });
  let flightRows = [];
  let arrivalRows = [];
  let flightRowsLoaded = false;
  let weatherNow = null;
  let documentModel = loadDraft();
  // v24278 — two ways to see this page: the start page (what to make, and the
  // designs there are) and the simple view (the picture and one panel, in
  // plain words). See THE EASY WAY below.
  let view = 'start';
  // the editor of the real boards (js/studio-board.js), made with the page
  let boardEditor = null;
  function onBoard() { return Boards.isBoard(documentModel); }
  let selectedModuleId = null;
  let selectedScene = 'default';
  let previewLanguage = documentModel.languages.primary;
  let toastTimer = null;
  let hushed = false;
  let assetManifest = null;
  let mediaLibrary = null;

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
    return Schema.newDocument({ airport: airportContext, blank: true, name: airportContext.iata + ' screen' });
  }

  // NOTHING IS KEPT BEFORE THE FIRST CHANGE. A screen just made is only on
  // this page: not in the list, not in the address, not at the airport. The
  // first change, or putting it on a TV, keeps it (keepFresh).
  let freshOne = null;
  function untouched() { return !!freshOne && freshOne.id === documentModel.id && (freshOne.was === null || freshOne.was === documentSnapshot()); }
  function keepFresh() {
    if (!freshOne || freshOne.id !== documentModel.id) return;
    const others = freshOne.others || [];
    rememberMade(documentModel.id, freshOne.was);
    freshOne = null;
    createdHere[documentModel.id] = true;
    if (view !== 'start') nameAddress(documentModel.id);
    persistDraft();
    if (others.length) keepOthers(others);
  }
  // (others: the designs made in the same press, of a set that goes on more
  // than one TV. They are on this page alone until one of the set is kept)
  function startFresh(created, message, others) {
    freshOne = { id: created.id, was: null, others: others || [] };
    adoptDocument(created, message);
    freshOne.was = documentSnapshot();
  }
  // One of them is kept: so are the others, each a design of its own.
  function keepOthers(others) {
    others.forEach(function (doc) { rememberMade(doc.id, snapshotOf(doc)); createdHere[doc.id] = true; });
    writeDocuments(loadDocuments().concat(others));
    if (cloud.canChange) others.reduce(function (chain, doc) { return chain.then(function () { return cloudSave(doc); }); }, Promise.resolve());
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
  // (the screens of a set go together: a change in one of them keeps them all)
  function nothingIn(entry) {
    const mark = entry && Schema.setMark(entry.set);
    return nothingInOne(entry) && (!mark || membersOf(mark.id).every(function (one) { return !!one.local && nothingInOne(one.local); }));
  }
  function nothingInOne(entry) {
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
      const typed = $('#easyName').value.trim();
      if (typed !== String(documentModel.name || '').trim()) documentModel.name = typed || 'Untitled display';
    }
    clearTimeout(keepTimer);
    keepTimer = null;
    headsFollowed();
    if (untouched()) { if (message) toast(message); return; }
    keepFresh();
    documentModel.updatedAt = new Date().toISOString();
    if (captureHistory()) { if (lookOnly()) ownCopy(); else noteChange(documentModel.id, true); }
    if (!persistDraft()) return;
    scheduleCloudSave();
    updateSaveState();
    renderSet();
    if (message) toast(message);
  }

  /* ── Undo / redo ───────────────────────────────────────────────────── */

  const HISTORY_LIMIT = 50;
  let historyUndo = [];
  let historyRedo = [];
  let historySnapshot = null;

  function documentSnapshot() { return snapshotOf(documentModel); }
  function snapshotOf(doc) {
    const copy = JSON.parse(JSON.stringify(doc));
    copy.updatedAt = '';
    // (looked at in a language that is read the other way it is the same design)
    Schema.turnReading(copy, 'ltr'); Schema.asUsual(copy);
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
    if (!documentModel.scenes.some(function (scene) { return scene.id === selectedScene; })) selectedScene = 'default';
    choosing = null;
    if (!selectedModule() && !sectionNow() && !severalNow()) selectedModuleId = null;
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

  // (words typed a moment ago are a step of their own. A picture that was dropped
  // after the last step, and is still on its way, is what is taken back first)
  function undo() {
    if (keepTimer) saveDraft();
    const own = lastComing();
    if (own) { own.off = true; updateHistoryButtons(); toast('The picture is not put on the screen.'); return; }
    if (!historyUndo.length) return;
    coming.forEach(function (one) { one.undone = true; });
    historyRedo.push(documentSnapshot());
    restoreSnapshot(historyUndo.pop());
  }

  function redo() {
    if (!historyRedo.length) return;
    historyUndo.push(documentSnapshot());
    restoreSnapshot(historyRedo.pop());
  }

  // v24324 - the pictures that were dropped and are still on their way: { step:
  // what the design was then, off: taken back, undone: staff stepped back since }
  const coming = [];
  function lastComing() { return coming.filter(function (one) { return !one.off && one.step === historySnapshot; }).pop() || null; }

  function updateHistoryButtons() {
    $('#easyUndo').disabled = !historyUndo.length && !lastComing();
    $('#easyRedo').disabled = !historyRedo.length;
  }

  /* ── Model helpers ─────────────────────────────────────────────────── */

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

  function selectModule(id) {
    selectedModuleId = id;
    renderCanvas();
    renderEasyPanel();
  }

  // where the parts of a screen stand (2 to 98 %), unless one may touch the
  // edge: at 3 % the first touch of a part made it narrower
  const SAFE_INSET = 2;
  // pulled on so far past the edge of the screen, a part goes to it
  const PULLED_ON = 1;
  // (module: a Colour box can be as thin as a line, studio-schema.js leastSide)
  function clampLayout(layout, keepSafe, module) {
    const inset = keepSafe && documentModel.canvas.safeArea ? SAFE_INSET : 0, least = Schema.leastSide(module && module.type);
    const result = {
      w: Math.min(100 - inset * 2, Math.max(least, layout.w)),
      h: Math.min(100 - inset * 2, Math.max(least, layout.h))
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

  /* ── The looks of a screen ─────────────────────────────────────────────
     In the usual look a change is a change of the part itself. In another
     look (a scene of the design, THE LOOKS OF A SCREEN below) it is kept with
     that look: its place, whether it is there, and what it says. */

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
    if (!overrideTargetScene()) { module.enabled = enabled; return; }
    const entry = overrideEntry(module.id);
    if (enabled === (module.enabled !== false)) delete entry.enabled; else entry.enabled = enabled;
    if (!Object.keys(entry).length) clearOverride(module.id);
  }

  function commitProp(module, key, value) {
    if (overrideTargetScene()) {
      const entry = overrideEntry(module.id);
      entry.props = entry.props || {};
      if (value === '' || value == null) delete entry.props[key];
      else entry.props[key] = value;
      if (!Object.keys(entry.props).length) delete entry.props;
      // nothing of its own left: the part is as in the usual look again
      if (!Object.keys(entry).length) delete overrideTargetScene().overrides[module.id];
      return;
    }
    if (value === '' || value == null) delete module.props[key];
    else module.props[key] = value;
  }

  // A choice with a usual answer, which is not written in a design. In another
  // look it is, where the usual look has something else.
  function commitChoice(module, key, value, usual) {
    const other = overrideTargetScene() && module.props[key] != null && module.props[key] !== usual;
    commitProp(module, key, value !== usual || other ? value : null);
  }

  function clearOverride(moduleId) {
    const scene = overrideTargetScene();
    if (scene && scene.overrides) delete scene.overrides[moduleId];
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

  function baseRows(direction) {
    const rows = inMoment(!flightRowsLoaded ? StudioData.PREVIEW_FLIGHTS[direction === 'arrivals' ? 'arrivals' : 'departures'] : direction === 'arrivals' ? arrivalRows : flightRows, direction);
    // v24310 - the aeroplane of the flight at a gate comes in as another one
    const first = documentModel.family === 'gids' && direction !== 'arrivals' && rows[0], coming = first ? StudioData.exampleComing(airportContext.iata, first) : [];
    return rows.map(function (flight) {
      const location = direction === 'arrivals' ? (flight.belt || '—') : (flight.gate || flight.belt || '—');
      // (as the player hands them over: the facts of the flight ride on its row)
      return StudioData.withFacts([flight.flight, flight.city + (flight.airport ? ' (' + flight.airport + ')' : ''), location, flight.time, flight.status], flight, flight === first ? coming : []);
    });
  }

  /* ── THE MOMENTS OF A SCREEN, TO LOOK AT (v24307) ──────────────────────
     A gate changes with its flight, and nobody waits an afternoon to see it:
     under the picture the example flight can be put in each moment of its day.
     It is the example alone (StudioData.exampleMoment), in this page alone:
     nothing of it is in the design, and no TV hears of it. */
  const GATE_MOMENTS = [['waiting', 'Waiting'], ['countdown', 'Last minutes'], ['boarding', 'Boarding'], ['final', 'Final call'], ['closed', 'Gate closed'], ['delayed', 'Late'], ['cancelled', 'Cancelled'], ['none', 'No flight']];
  const BELT_MOMENTS = [['bags', 'Landed'], ['coming', 'Not here yet'], ['none', 'No flight']];
  // v24308 - and the flight that has moved to another gate, on the screens
  // that say it by themselves (Render.saysAlways)
  const MOVED = ['moved', 'Gate change'];
  let previewMoment = '';
  // a screen of pieces, or one with a look for a moment of its flight; the
  // ready gate screens of before keep the example flights they had
  function followsOneFlight(doc) {
    return Schema.madeFromEmpty(doc) || (doc.modules || []).some(function (module) { return module.type === 'flight-piece'; }) || (doc.scenes || []).some(function (look) { return !!momentOfRule(look.rule); });
  }
  function momentsOf(doc) { return !followsOneFlight(doc) ? [] : doc.family === 'gids' ? Render.saysAlways(doc) ? GATE_MOMENTS.slice(0, -1).concat([MOVED], GATE_MOMENTS.slice(-1)) : GATE_MOMENTS : doc.family === 'bids' ? BELT_MOMENTS : []; }
  function momentNow() {
    // (a cancelled flight is one that has no boarding time)
    const list = momentsOf(documentModel), asked = previewMoment === 'no-boarding' ? 'cancelled' : previewMoment;
    return (list.find(function (item) { return item[0] === asked; }) || list[0] || [''])[0];
  }
  // the moment a rule waits for: gate-boarding is boarding, belt-bags is bags
  function momentOfRule(rule) { const found = rule && rule.kind === 'data' && /^(?:gate|belt)-(.+)$/.exec(rule.condition); return found ? found[1] : ''; }
  function inMoment(rows, direction) {
    const moment = momentNow(), arrivals = direction === 'arrivals', here = function (flight) { return flight.status === 'Landed' || flight.status === 'Arrived'; };
    // on a flight list, one that has left is not the next one
    if (!moment) return !arrivals && followsOneFlight(documentModel) && documentModel.family === 'fids' ? rows.filter(function (flight) { return flight.status !== 'Departed'; }) : rows;
    if (documentModel.family === 'bids') return !arrivals ? rows : moment === 'none' ? [] : rows.filter(function (flight) { return moment === 'bags' || !here(flight); });
    if (arrivals) return rows;
    if (moment === 'none') return [];
    // the flight of the gate in that moment, then the others that leave from it
    const moved = moment === 'moved', first = StudioData.exampleMoment(airportContext.iata, moved ? 'waiting' : moment);
    if (!first.length) return rows;
    // (the look for a gate with no other flight is seen without the others)
    const other = function (flight) { return flight.flight !== first[0].flight && flight.status === 'On time'; };
    const next = previewMoment === 'last' ? [] : rows.filter(function (flight) { return other(flight) && StudioData.samePlace(flight.gate, first[0].gate); });
    // v24310 - a gate that has one example flight alone: the next ones of the
    // airport stand in, so the list "Later at this gate" is seen with flights
    if (!next.length && !moved && previewMoment !== 'last' && (documentModel.modules || []).some(function (module) { return !!module.props && module.props.later === true; })) {
      const at = rows.findIndex(function (flight) { return flight.flight === first[0].flight; });
      return first.concat(rows.slice(at + 1).filter(other).slice(0, 2).map(function (flight) { return Object.assign({}, flight, { gate: first[0].gate }); }));
    }
    return moved ? next : first.concat(next);
  }
  // The flight that left the gate, and an example gate it went to.
  function movedExample() {
    if (documentModel.family !== 'gids' || momentNow() !== 'moved') return [];
    const flight = StudioData.exampleMoment(airportContext.iata, 'waiting')[0];
    const other = flight && flightRows.find(function (row) { return row.gate && !StudioData.samePlace(row.gate, flight.gate); });
    return other ? [{ flight: flight.flight, city: StudioData.withFacts([], flight).facts.city, to: String(other.gate) }] : [];
  }
  // with no flight a TV still knows its own gate or belt: so does the example
  function ownNumber(family, place) {
    if (documentModel.family !== family || ['none', 'moved'].indexOf(momentNow()) === -1) return '';
    const first = (family === 'gids' ? StudioData.exampleMoment(airportContext.iata, 'waiting') : StudioData.PREVIEW_FLIGHTS.arrivals)[0];
    return first && first[place] || '';
  }
  // Another moment is looked at: with it the look a TV would show then, so
  // that a change is made in the look that is seen. A look of another kind
  // (the night) stays the one that is changed.
  function lookAtMoment(moment) {
    previewMoment = moment;
    const context = renderContext(), then = Render.evaluateStateRules(documentModel, { airport: context.airport, rows: context.rows, nowMs: context.nowMs, flightNowMs: context.flightNowMs });
    const now = documentModel.scenes.find(function (look) { return look.id === selectedScene; });
    pickLook(then !== 'default' || now && momentOfRule(now.rule) ? then : selectedScene, true);
  }

  /* ── THE LOOKS OF A SCREEN ─────────────────────────────────────────────
     A design has its usual look, and can have others that come on by
     themselves: between two hours every day, or while a flight is boarding,
     late or cancelled (the scenes of the design, with a rule each; the TV
     follows them, Render.evaluateStateRules). A look says only what is not as
     usual: what it does not say follows the usual look.
     Older designs have three ready ones (READY_LOOKS) nobody asked for. They
     stand in the list when they can change something on a TV, and stay in
     the design, unseen, when they cannot. v24284 — one with a "when" changes
     a TV also when it tints the rows of a flight list (Render rowSceneClass),
     and when it wins over a look of the list, which the TV then leaves out. */
  const READY_LOOKS = ['highlight', 'delay', 'emergency'];
  const READY_LOOK_NAMES = { 'Operational highlight': 'Boarding', 'Delay emphasis': 'Late flights', 'Emergency override': 'Emergency' };
  const LOOK_WHEN = [['any-boarding', 'When a flight is boarding'], ['any-delayed', 'When a flight is late'], ['any-cancelled', 'When a flight is cancelled'], ['no-flights', 'When no flight is listed'], ['arrivals-active', 'When arrivals are listed'],
    // v24307 - of the one flight of a gate, or of a belt (studio-render.js flightRuleMatches)
    ['gate-none', 'When there is no flight at the gate'], ['gate-waiting', 'Before boarding, while people wait'], ['gate-countdown', 'In the last 10 minutes before boarding'], ['gate-boarding', 'While the gate is boarding'], ['gate-final', 'At the final call'],
    ['gate-closed', 'When the gate is closed'], ['gate-delayed', 'When the flight is late'], ['gate-cancelled', 'When the flight is cancelled'], ['gate-last', 'When no other flight leaves from the gate today'], ['gate-no-boarding', 'When it has no boarding time'],
    ['belt-bags', 'When the flight has landed'], ['belt-none', 'When there is no flight at the belt']];
  // what a look of this kind of screen can wait for, its own flight first
  function whenChoices(now) {
    const of = function (family) { return LOOK_WHEN.filter(function (item) { return (Schema.SCENE_RULE_CONDITIONS.find(function (rule) { return rule.id === item[0]; }) || {}).family === family; }); };
    const option = function (item) { return '<option value="' + item[0] + '"' + (item[0] === now ? ' selected' : '') + '>' + item[1] + '</option>'; };
    const own = of(documentModel.family), all = of(undefined).map(option).join(''), hours = option(['time', 'Every day, between two hours']);
    if (!own.length) return hours + all;
    return hours + '<optgroup label="' + (documentModel.family === 'gids' ? 'The flight of this gate' : 'The flight of this belt') + '">' + own.map(option).join('') + '</optgroup><optgroup label="All the flights">' + all + '</optgroup>';
  }
  function lookName(look) { return READY_LOOK_NAMES[look.label] || look.label; }
  function lookHours(rule) { return window.BoardStrings.clockText(rule.from, 'en') + ' to ' + window.BoardStrings.clockText(rule.to, 'en'); }
  function lookWhen(look) {
    const rule = look.rule || {};
    if (rule.kind === 'time') return 'Every day, ' + lookHours(rule);
    const found = rule.kind === 'data' && LOOK_WHEN.find(function (item) { return item[0] === rule.condition; });
    return found ? found[1] : 'Never on a TV: say when';
  }
  // In the order a TV weighs them, the one that wins last: the highest number,
  // and of two with the same number the first of the design.
  function looksOf(doc) {
    const every = doc.scenes || [];
    const order = function (a, b) { return a.priority - b.priority || every.indexOf(b) - every.indexOf(a); };
    const ruled = function (look) { return look.id !== 'default' && !!look.rule && look.rule.kind !== 'none'; };
    const rows = (doc.modules || []).some(function (module) { return module.type === 'flight-table' || module.type === 'claim-table'; });
    const shown = every.filter(function (look) {
      if (look.id === 'default') return false;
      if (READY_LOOKS.indexOf(look.id) === -1 || look.id === selectedScene) return true;
      return ruled(look) && (look.id === 'emergency' || Object.keys(look.overrides || {}).length > 0 || (rows && (look.id === 'delay' || look.id === 'highlight')));
    });
    // one left out that wins over one of the list is in it too (and may win over another)
    for (let more = true; more;) {
      more = false;
      every.forEach(function (look) {
        if (ruled(look) && shown.indexOf(look) === -1 && shown.some(function (other) { return order(other, look) < 0; })) { shown.push(look); more = true; }
      });
    }
    return shown.sort(order);
  }
  // (stay: the moment that is looked at stays; else a look for a moment of the
  // flight is seen with the flight in that moment)
  function pickLook(id, stay) {
    const picking = documentModel.scenes.find(function (look) { return look.id === id; });
    selectedScene = picking ? id : 'default';
    if (picking && !stay && momentOfRule(picking.rule)) previewMoment = momentOfRule(picking.rule);
    const picked = selectedModule();
    choosing = null;
    if (picked ? effectiveModuleById(picked.id).enabled === false : !sectionNow() && !severalNow()) selectedModuleId = null;
    renderCanvas(); renderEasyPanel(true);
  }
  // One lower in the list: the two change places, and the numbers go on rising.
  function lowerLook(id) {
    const list = looksOf(documentModel), at = list.findIndex(function (look) { return look.id === id; });
    if (at < 0 || !list[at + 1]) return;
    const numbers = list.map(function (look) { return look.priority; });
    list.splice(at + 1, 0, list.splice(at, 1)[0]);
    list.reduce(function (before, look, index) { look.priority = Math.max(numbers[index], before + 1); return look.priority; }, -1);
  }
  function deleteLook(look) {
    const marks = look.overrides || {};
    // what was put on the picture in this look alone goes with it
    documentModel.modules = documentModel.modules.filter(function (module) {
      const extra = Schema.blockDefinition(module.type) || module.type === 'flight-piece' || module.type === 'logo' || Schema.madeFromEmpty(documentModel) || documentModel.modules.some(function (other) { return other !== module && other.type === module.type; });
      return !(module.enabled === false && extra && marks[module.id] && marks[module.id].enabled === true &&
        !documentModel.scenes.some(function (other) { return other !== look && other.overrides && other.overrides[module.id] && other.overrides[module.id].enabled; }));
    });
    documentModel.scenes = documentModel.scenes.filter(function (other) { return other !== look; });
    Schema.tidySections(documentModel);
    if (selectedScene === look.id) selectedScene = 'default';
    if (!selectedModule()) selectedModuleId = null;
    render(); renderEasyPanel(true);
    saveDraft('Deleted. Undo brings it back.');
  }
  // A name, and when: a look without a "when" is never on a TV, so none is made.
  // of one design, the usual one with them (the server's number)
  const LOOKS_MOST = 12;
  function lookWindow(look) {
    if (!look && documentModel.scenes.length >= LOOKS_MOST) {
      easyWindow('No more looks fit on this screen', '<p>Delete one you do not need, then add this one.</p>', [['OK', easyClose, 'go']]);
      return;
    }
    const rule = look && look.rule || { kind: 'none' }, now = rule.kind === 'time' ? 'time' : rule.kind === 'data' ? rule.condition : '';
    const hours = function (value) { return String(value || '').padStart(5, '0'); };
    easyWindow(look ? 'Change “' + lookName(look) + '”' : 'Another look at certain times', '<p>' + (look ? 'Its name, and when it shows. What is on it, you change on the picture.' : 'The same screen, with other words, pictures or colours for a while. The TV changes by itself, and back.') + '</p>' +
      '<label class="easy-field"><span>Its name</span><input id="lookName" maxlength="40" autocomplete="off" placeholder="Night" value="' + escapeHTML(look ? lookName(look) : '') + '"></label>' +
      '<label class="easy-field"><span>When does it show?</span><select id="lookWhen">' + (now ? '' : '<option value="" selected disabled>Pick one</option>') +
      whenChoices(now) + '</select></label>' +
      '<div class="easy-two" id="lookHours"' + (now === 'time' ? '' : ' hidden') + '><label class="easy-field"><span>From</span><input type="time" id="lookFrom" value="' + (now === 'time' ? hours(rule.from) : '') + '"></label><label class="easy-field"><span>To</span><input type="time" id="lookTo" value="' + (now === 'time' ? hours(rule.to) : '') + '"></label></div>' +
      '<p class="easy-error" id="lookLine" role="alert"></p>', [['Cancel', easyClose], [look ? 'Keep it' : 'Add it', function () {
      const name = $('#lookName').value.replace(/[<>]/g, '').trim(), when = $('#lookWhen').value, from = $('#lookFrom').value, to = $('#lookTo').value;
      const wrong = !name ? ['#lookName', 'Give it a name.'] : documentModel.scenes.some(function (other) { return other !== look && other.id !== 'default' && lookName(other).toLowerCase() === name.toLowerCase() && looksOf(documentModel).indexOf(other) !== -1; }) ? ['#lookName', 'There is a look with that name already.']
        : !when ? ['#lookWhen', 'Say when it shows.'] : when === 'time' && (!from || !to) ? [from ? '#lookTo' : '#lookFrom', 'Say from when to when.'] : when === 'time' && from === to ? ['#lookTo', 'From and To are the same hour.'] : null;
      if (wrong) { $('#lookLine').textContent = wrong[1]; $(wrong[0]).focus(); return; }
      keepLook(look, name, when === 'time' ? { kind: 'time', from: from, to: to } : { kind: 'data', condition: when });
      easyClose();
    }, 'go']]);
    $('#lookWhen').addEventListener('change', function () { $('#lookHours').hidden = this.value !== 'time'; if (this.value === 'time') $('#lookFrom').focus(); });
  }
  function keepLook(look, name, rule) {
    if (look) {
      if (name !== lookName(look)) look.label = name;
      look.rule = rule;
      if (look.id === selectedScene && momentOfRule(rule)) previewMoment = momentOfRule(rule);
      renderCanvas(); renderEasyPanel(true); saveDraft();
      return;
    }
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'look';
    let id = 'scene_' + slug;
    for (let number = 2; documentModel.scenes.some(function (other) { return other.id === id; }); number += 1) id = 'scene_' + slug + '-' + number;
    // it wins over the ones there are; the red Emergency goes on winning
    const most = documentModel.scenes.reduce(function (high, other) { return other.id === 'emergency' ? high : Math.max(high, other.priority || 0); }, 10);
    documentModel.scenes.push(Schema.normalizeScene({ id: id, label: name, priority: most + 1, rule: rule }, documentModel.scenes.length));
    selectedScene = id;
    selectedModuleId = null;
    if (momentOfRule(rule)) previewMoment = momentOfRule(rule);
    render(); renderEasyPanel(true);
    saveDraft('Now change what is different in “' + name + '”.');
  }

  // UNDER THE PICTURE: which look is changed (when there is more than one), and
  // which language is looked at (when the TV shows them in turn). The second
  // changes the preview alone, never the design.
  function renderUnder() {
    const box = $('#easyUnder');
    const looks = onBoard() ? [] : looksOf(documentModel), turns = onBoard() ? [] : turnsOf(documentModel), now = turnNow()[0], moments = onBoard() ? [] : momentsOf(documentModel);
    const html = (looks.length ? '<div><span>You are changing:</span>' + choiceRow('look', [['default', 'The usual look']].concat(looks.map(function (look) { return [escapeHTML(look.id), escapeHTML(lookName(look))]; })), selectedScene) + '</div>' : '') +
      // what is only to look at: the moment of the flight, and the language
      (moments.length || turns.length > 1 ? '<div><span>Only to look:</span>' + (moments.length ? choiceRow('moment', moments, momentNow()) : '') +
        (turns.length > 1 ? choiceRow('turn', turns.map(function (turn) { return [turn[0], escapeHTML(languageNames(turn))]; }), now) : '') + '</div>' : '');
    box.hidden = !html;
    if (box.dataset.now !== html) { box.innerHTML = html; box.dataset.now = html; }
  }

  // THE LANGUAGES A TV SHOWS IN TURN, as the player does (studio-player.js
  // languageTurns): one at a time, and on a check-in screen two together
  function turnsOf(doc) {
    const list = Render.languagesOf(doc), step = doc.family === 'checkin' ? 2 : 1, turns = [];
    for (let at = 0; at < list.length; at += step) turns.push(list.slice(at, at + step));
    return turns;
  }
  // the turn that is looked at: the one with the language picked under the
  // picture (previewLanguage), else the first
  function turnNow() {
    const turns = turnsOf(documentModel);
    return turns.find(function (turn) { return turn.indexOf(previewLanguage) !== -1; }) || turns[0] || ['en'];
  }

  function renderContext(overrides) {
    const turns = turnsOf(documentModel), turn = turnNow();
    const language = languageOf(turn[0]);
    const at = turns.findIndex(function (item) { return item[0] === turn[0]; }), departures = baseRows('departures');
    return Object.assign({
      airport: documentModel.airport,
      family: documentModel.family,
      canvas: documentModel.canvas,
      language: language.code,
      languages: documentModel.family === 'checkin' ? turn : undefined,
      turns: Render.languagesOf(documentModel),
      direction: language.direction,
      scene: selectedScene,
      clock: clockNow(language.code),
      weather: weatherNow,
      destinationWeather: weatherThere(departures[0]),
      weatherOf: function (code) { return StudioData.exampleWeather(code, documentModel.airport.timezone); },
      rows: { departures: departures, arrivals: baseRows('arrivals') },
      // the code alone, as a TV prints it (studio-player.js nextLanguageLabel)
      nextLanguage: turns.length > 1 ? turns[(at + 1) % turns.length][0].toUpperCase() : '',
      brandLogo: documentModel.brand && documentModel.brand.logo || '',
      // v24329 - the other logos the airport gave its screens
      kit: cloud.kit,
      nowMs: Date.now(),
      // the examples leave around ten past ten: so is it for their pieces
      flightNowMs: exampleClock(),
      gate: ownNumber('gids', 'gate'),
      belt: ownNumber('bids', 'belt'),
      // (v24327: the shape of the picture, for what is worked out before it is drawn)
      screenShape: documentModel.canvas,
      // v24308 - the logo of the company, the night of a city, a gate change
      ownLogo: cloud.kit.logo,
      darkAt: function (code) { return StudioData.darkAt(code, exampleClock()); },
      gateMoves: movedExample(),
      pieceNames: STANDS_FOR,
      selectedId: selectedModuleId,
      editing: true
    }, overrides || {});
  }
  // v24310 - where the flight goes the example weather is that of the place, so
  // that "The city of the flight" and "Here" are seen to be two (on a screen made
  // from a template; the others keep the one example they had)
  function weatherThere(row) {
    const code = row && row.facts && row.facts.code;
    return code && weatherNow && documentModel.modules.some(function (part) { return !!(Templates.partOf(part.id) || Templates.cameFrom(part.id)); }) ? StudioData.exampleWeather(code, documentModel.airport.timezone) : undefined;
  }
  function exampleClock() { return StudioData.exampleNow((window.OrionStudioFlight || {}).AIRPORT_ZONES && window.OrionStudioFlight.zoneOf(airportContext.iata) || 'UTC'); }

  let partsOn = {};   // since when each module is on the canvas: how it comes on
  function renderCanvas() {
    if (view === 'start') return;
    const canvas = $('#studioCanvas');
    canvas.hidden = onBoard();
    $('.easy-example').hidden = !onBoard() && !showsFlights(Render.effectiveModules(documentModel, selectedScene));
    renderUnder(); renderChoosing();
    if (onBoard()) { boardEditor.draw(); return; }
    boardEditor.hide();
    const context = renderContext();
    // (the pieces of a part stand the way this language is read)
    Schema.turnReading(documentModel, context.direction === 'rtl' ? 'rtl' : 'ltr', Render.bothWay(context));
    context.marks = marksNow();
    canvas.dataset.direction = context.direction;
    canvas.style.aspectRatio = documentModel.canvas.width + ' / ' + documentModel.canvas.height;
    canvas.style.width = simpleWidth() + 'px';
    clearOfChoosing(canvas);
    // v24237 — the canvas in design pixels, as the player draws it: the same
    // screen as on the TV, scaled down (css/studio-modules.css --dp)
    canvas.style.setProperty('--canvas-w', String(documentModel.canvas.width));
    partsOn = Render.partsSince(partsOn, documentModel, context.scene, context.nowMs);
    context.since = partsOn;
    // (while its row is laid out, the lines are round the things of the row)
    if (rowNow()) { context.selectedId = null; context.heldList = rowOpen.id; }
    // (and while the times of an advert are set, that picture is the one seen)
    if (adPicked && adPicked.id !== selectedModuleId) adPicked = null;
    context.heldAd = adPicked;
    canvas.innerHTML = Render.canvasHTML(documentModel, context);
    Render.fitText(canvas);
    drawRowLines(); sayRow();
    if (pointed) pointTo(pointed);
  }

  // while things are chosen the picture says what to do, and has the way out
  function renderChoosing() {
    $('#easyChoosing').hidden = !choosing;
    $('#studioCanvas').classList.toggle('is-choosing', !!choosing);
    $('#easyChooseDone').disabled = !choosing || choosing.ids.length < 2;
  }
  // those words stand above the picture, never on it: it gives way where it must
  function clearOfChoosing(canvas) {
    const area = $('.canvas-area'), words = $('#easyChoosing');
    area.style.paddingTop = '';
    const end = choosing ? words.offsetTop + words.offsetHeight + 8 : 0;
    if (end <= canvas.offsetTop) return;
    area.style.paddingTop = end + 'px';
    canvas.style.width = simpleWidth(end - 20) + 'px';
  }

  // "Example flights" stands under the picture where there are flights on it
  const FLIGHT_PARTS = ['flight-table', 'claim-table', 'gate-flight', 'belt-hero', 'flight-assignment', 'flight-piece', 'city-photo', 'earth-map'];
  function showsFlights(modules) {
    return modules.some(function (module) { return module.enabled !== false && (FLIGHT_PARTS.indexOf(module.type) !== -1 || JSON.stringify(module.props || {}).indexOf('{flight') !== -1); });
  }

  // the exact place of a part is read and typed in pixels of the screen
  function pxFromPercent(value, axis) {
    const base = axis === 'x' ? documentModel.canvas.width : documentModel.canvas.height;
    return Math.round(value / 100 * base);
  }

  function percentFromPx(value, axis) {
    const base = axis === 'x' ? documentModel.canvas.width : documentModel.canvas.height;
    return (Number(value) || 0) / base * 100;
  }

  // THE NAME UNDER A PICTURE, as a person reads it: the files are named for the
  // boards (a code, a size, a running number, the words of the trade).
  const AIRPORT_LOGO_FILE = /^\/logos\/airports\/(mark-|shape-)?([A-Z]{4})-/;
  // (v24322: a white bar with the sign cut out of it, and a smaller copy of the
  // white one: neither is offered)
  const PICTURES_LEFT_OUT = ['/logos/airports/CYQM-white.svg', '/logos/airports/mark-CYQM-white.png'];
  function airportOfLogo(item) { const its = AIRPORT_LOGO_FILE.exec(item.path || ''); return !its ? '' : its[2] === 'YSSY' ? 'SYD' : its[2].replace(/^C(?=[A-Z]{3}$)/, ''); }
  function cityName(code) {
    const its = code === 'NYC' ? 'New York' : (window.FIDS_SHARED_CITY || {})[code];
    return !its ? '' : its.toLowerCase().replace(/(^|[^a-zà-ÿ'])([a-zà-ÿ])/g, function (all, before, first) { return before + first.toUpperCase(); }).replace(/-(De|La)(?=-)/g, function (word) { return word.toLowerCase(); });
  }
  const PICTURE_NAMES = { 'adverttfs': 'Air Canada map', 'airnova spread': 'Air Nova pages', 'CDNDC10': 'Canadian DC-10', 'met hero on va vous mr p': 'Mr. Porter on a cloud', 'met mr porter drink': 'Mr. Porter with a drink' };
  const FILE_WORDS = [[/[_\s-]+/g, ' '], [/\.(svg|png|jpe?g|webp|gif)$/i, ''], [/\s*\d{2,5} ?[x×] ?\d{2,5}( ?px)?\b/gi, ''], [/^\d{3} (?=[A-Z])/, ''], [/ \d{5,}$/, ''], [/ (rgb|cmyk)\b.*$|@\S+/i, '']];
  const LOGO_WORDS = [[/ wordmark\b/gi, ' name'], [/ colou?r$/i, ', in colour'], [/ mono(chrome)?$/i, ', one colour'], [/(?: monochrome)? (light|dark|black|white)$/i, function (all, word) { return ', ' + word.toLowerCase(); }]];
  function pictureName(item) {
    const raw = String(item.name || ''), tidy = function (text, word) { return text.replace(word[0], word[1]); };
    if (Object.prototype.hasOwnProperty.call(PICTURE_NAMES, raw)) return PICTURE_NAMES[raw];
    const airport = airportOfLogo(item);
    if (airport) return LOGO_WORDS.reduce(tidy, (cityName(airport) || airport) + ' airport ' + (/\/shape-/.test(item.path) ? 'sign alone' : 'logo') + raw.replace(/^((mark|shape) )?[A-Z]{4}/, ''));
    // a photo of a city of the boards: by its city
    const city = /^\/logos\/cities\/([A-Z]{3})(-night)?\./.exec(item.path || ''), its = city && cityName(city[1]);
    if (its) return its + (city[2] ? ', by night' : '');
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

  // (allowed: which addresses fit, for a part of a real board. about: the title
  // and a first line of its own, where the picture is for more than one screen)
  // (v24322: about.logo, where a logo is asked for: those of this airport stand
  // first, then the other logos, and what is no logo after them. most: how many
  // are shown; "Show 60 more" under them goes on.)
  const PICKER_STEP = 60;
  function logoRank(item) {
    const path = String(item.path || ''), iata = documentModel.airport.iata;
    if (path.indexOf('/logos/airports/') === 0) return path.indexOf('C' + iata + '-') !== -1 || path.indexOf('-' + iata + '-') !== -1 ? 0 : 1;
    return path.indexOf('/logos/past/') === 0 ? 4 : /^(airline|brand|hotel|livery)$/.test(item.category || '') ? 2 : 3;
  }
  // as people type it: without the accents, the dots and the apostrophes (st johns,
  // montreal), every word of it somewhere, a short one where a word begins
  function plainWords(text) { return String(text || '').normalize('NFD').replace(/[\u0300-\u036f.'\u2019]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function wordsFit(query, texts) {
    const all = ' ' + texts.map(plainWords).join(' '), words = plainWords(query).split(' ').filter(Boolean);
    return !!words.length && words.every(function (word) { return all.indexOf(word.length < 3 ? ' ' + word : word) !== -1; });
  }
  // two letters that are the code of an airline find that airline, not every
  // name with those letters in it
  function pictureFits(item, query) {
    const airline = /^[a-z0-9]{2}$/.test(query) && (window.FIDS_SHARED_AIRLINE || {})[query.toUpperCase()];
    if (airline) return new RegExp('^' + query + '( |-|_|$)', 'i').test(item.name || '') || pictureName(item).toLowerCase().indexOf(String(airline).toLowerCase()) !== -1;
    const airport = airportOfLogo(item);
    return wordsFit(query, [pictureName(item), item.name, item.file, item.iata, item.group, item.category, airport, airport && airport === documentModel.airport.iata ? documentModel.airport.name : '']);
  }
  function openAssetPicker(onPick, requestedQuery, allowed, about, most) {
    const query = String(requestedQuery || '').trim().toLowerCase(), shown = most || PICKER_STEP;
    let more = 0;
    function body() {
      if (!assetManifest || !Array.isArray(assetManifest.items)) return '<div class="section-empty">' + 'Loading the pictures…' + '</div>';
      const found = assetManifest.items.filter(function (item) {
        if (item.category === 'weather') return false;
        // a film in the library is not a picture: it showed as an empty tile
        if (!/\.(svg|png|jpe?g|webp|gif)$/i.test(item.path)) return false;
        if (allowed && !allowed(item.path)) return false;
        if (PICTURES_LEFT_OUT.indexOf(item.path) !== -1 || window.OrionStudioCity && !window.OrionStudioCity.isOffered(item.path)) return false;
        return !query || pictureFits(item, query);
      });
      // (what begins with the word that was typed stands before what only has it)
      const begins = function (item) { return !query || plainWords(pictureName(item)).indexOf(plainWords(query)) === 0 ? 0 : 1; };
      if (query || about && about.logo) found.sort(function (a, b) { return begins(a) - begins(b) || (about && about.logo ? logoRank(a) - logoRank(b) : 0); });
      const items = found.slice(0, shown);
      // (v24322: the newest of their own first)
      const newest = function (a, b) { return (b.uploadedAt || 0) - (a.uploadedAt || 0); };
      // (v24308: first those of the airport, which its Managers brought)
      const brought = cloud.kit.pictures.slice().sort(newest).concat((mediaLibrary || []).slice().sort(newest)).filter(function (item) {
        if (allowed && !allowed(item.url)) return false;
        return !query || wordsFit(query, [item.label, item.category]);
      }), library = brought.slice(0, shown / 2);
      more = found.length - items.length + brought.length - library.length;
      if (!items.length && !library.length) return '<div class="section-empty">' + 'No picture has that word. Try another one.' + '</div>';
      // the whole name, on as many lines as it needs
      const tile = function (src, name, ours, out) {
        return (out ? '<div class="picker-own">' : '') + '<button class="picker-item" data-pick-src="' + escapeHTML(src) + '"' + (ours ? ' data-ours' : '') + ' title="' + escapeHTML(name) + '"><img src="' + escapeHTML(src) + '" loading="lazy" alt=""><small style="white-space:normal;overflow-wrap:anywhere">' + escapeHTML(name) + '</small></button>' + (out ? '<button type="button" class="easy-link" data-pick-out="' + escapeHTML(out) + '" aria-label="Take out ' + escapeHTML(name) + '">Take out</button></div>' : '');
      };
      const group = function (title, tiles) { return tiles.length ? '<h3 class="picker-heading">' + title + '</h3><div class="picker-grid">' + tiles.join('') + '</div>' : ''; };
      return group('Your pictures', library.map(function (item) { return tile(item.url, pictureName({ name: item.label || item.category }), true, item.airport ? item.id : ''); })) +
        group('Pictures and logos that come with it', items.map(function (item) { return tile(item.path, pictureName(item)); })) +
        (more > 0 ? '<div class="easy-row" style="margin-top:14px"><button type="button" class="easy-button" id="pickerMore">Show ' + Math.min(more, PICKER_STEP) + ' more</button></div>' : '');
    }
    $('#studioDialogContent').innerHTML = '<h2 class="dialog-title">' + escapeHTML(about ? about.title : 'Pick a picture') + '</h2>' + (about ? '<p class="dialog-copy"><strong>' + escapeHTML(about.line) + '</strong></p>' : '') + '<p class="dialog-copy">Type a word to search, then click the picture you want.</p>' +
      '<label class="asset-search" style="display:block;margin-bottom:12px"><input id="pickerSearch" type="search" value="' + escapeHTML(requestedQuery || '') + '" placeholder="Search logos, backgrounds, advertising…" style="width:100%"></label>' +
      (mayBring() ? '<button type="button" class="easy-button" id="pickerUpload" style="margin-bottom:12px">＋ Use a picture from this computer</button>' : '') +
      '<div id="pickerBody">' + body() + '</div>';
    $('#pickerBody').addEventListener('load', function (event) { showOnTile(event.target, event.target.closest('[data-ours]')); }, true);
    if (!$('#studioDialog').open) $('#studioDialog').showModal();
    const search = $('#pickerSearch');
    search.addEventListener('input', function () {
      openAssetPicker(onPick, search.value, allowed, about);
      const next = $('#pickerSearch');
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    });
    if ($('#pickerUpload')) $('#pickerUpload').addEventListener('click', function () {
      pictureFromHere(about && about.logo ? 'airport-logo' : 'background', function (address) { $('#studioDialog').close(); onPick(address); });
    });
    if ($('#pickerMore')) $('#pickerMore').addEventListener('click', function () {
      const seen = $$('[data-pick-src]').length;
      openAssetPicker(onPick, $('#pickerSearch').value, allowed, about, shown + PICKER_STEP);
      const next = $$('[data-pick-src]')[seen];
      if (next) next.focus();
    });
    $$('[data-pick-out]').forEach(function (button) {
      button.addEventListener('click', function () { takeOut(button.dataset.pickOut, function () { if ($('#studioDialog').open) openAssetPicker(onPick, $('#pickerSearch').value, allowed, about, shown); }); });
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
      openAssetPicker(onPick, $('#pickerSearch').value, allowed, about, shown);
      if (typing) $('#pickerSearch').focus();
    });
  }

  /* ── The parts of a design ─────────────────────────────────────────── */

  function duplicateModule(module) {
    const look = overrideTargetScene(), was = look ? effectiveModuleById(module.id) || module : module;
    if (!roomFor(1) || !roomForPictures([was])) return;
    // (a thing of the header is small: its copy stands beside it, as on other screens)
    const rows = makesRoom() && module.type !== 'head-piece', room = rows ? checkinRoom(placed(), module.type) : null;
    if (!room && rows && roomGivers(placed()).length) { toast(NO_ROOM); return; }
    if (room) moveAll(room.moves);
    const copy = Schema.normalizeModule({
      type: module.type,
      // made in another look, the copy stands in that look only
      enabled: look ? false : module.enabled,
      order: topOrder(),
      props: JSON.parse(JSON.stringify(was.props)),
      layout: room ? room.layout : clampLayout({ x: was.layout.x + 2, y: was.layout.y + 2, w: was.layout.w, h: was.layout.h }, moduleKeepsSafe(module), module)
    }, documentModel.family, documentModel.modules.length);
    documentModel.modules.push(copy);
    if (look) (look.overrides = look.overrides || {})[copy.id] = { enabled: true };
    selectModule(copy.id);
    saveDraft('Copied.');
  }

  function removeModule(module) {
    const look = overrideTargetScene();
    // in another look it goes from that look; a part that stands in no other
    // place is deleted
    if (look && (module.enabled !== false || inOtherLook(module.id, look))) {
      closeUp(module);
      commitEnabled(module, false);
      selectedModuleId = null;
      renderCanvas(); renderEasyPanel();
      saveDraft('Hidden in “' + lookName(look) + '” only.');
      return;
    }
    closeUp(module);
    dropPart(module.id);
    Schema.tidySections(documentModel);
    // nothing picked: with the next part picked a second press deleted that one
    selectedModuleId = null;
    renderCanvas(); renderEasyPanel();
    saveDraft('Deleted. Undo brings it back.');
  }

  function inOtherLook(id, look) {
    return documentModel.scenes.some(function (scene) { return scene !== look && scene.overrides && scene.overrides[id] && scene.overrides[id].enabled; });
  }
  function dropPart(id) {
    documentModel.modules = documentModel.modules.filter(function (item) { return item.id !== id; });
    documentModel.scenes.forEach(function (scene) {
      if (scene.overrides) delete scene.overrides[id];
    });
  }

  function topOrder() {
    return documentModel.modules.reduce(function (most, module) { return Math.max(most, module.order); }, -1) + 1;
  }

  /* ── Things kept together ──────────────────────────────────────────────
     v24308 - A SECTION: things that move, grow, are copied, hidden and
     deleted as one. Its marks are kept by studio-schema.js tidySections and
     hold in every look; where its things stand, and how big they are, is
     changed in the look on the picture, as for one part. The first press on
     one of them picks the whole, the next one that thing alone. */

  // what is picked (selectedModuleId): a part by its id, a section by this and its id
  const SECTION_KEY = 'section:';
  let choosing = null;
  function sectionById(id) { return (documentModel.sections || []).find(function (section) { return section.id === id; }) || null; }
  // its things as they stand in the look on the picture (all: the hidden ones too)
  function partsOf(id, all) {
    return Render.effectiveModules(documentModel, selectedScene).filter(function (part) { return part.section === id && (all || part.enabled !== false); });
  }
  // One counts where two or more of its things are on the picture: where one
  // alone is left, that one is picked as any other.
  function sectionAt(partId) {
    const part = moduleById(partId), section = part && part.section ? sectionById(part.section) : null;
    return section && partsOf(section.id).length > 1 ? section : null;
  }
  function sectionNow() {
    const key = String(selectedModuleId || '');
    const section = key.indexOf(SECTION_KEY) === 0 ? sectionById(key.slice(SECTION_KEY.length)) : null;
    return section && partsOf(section.id).length > 1 ? section : null;
  }
  // what the picture shows of it: the lines round what is chosen, or the frame
  function marksNow() {
    if (choosing) return { ids: choosing.ids, chosen: true };
    const many = severalNow();
    if (many) { const all = rowOf(many); return { ids: many.map(function (part) { return part.id; }), chosen: true, frame: { id: SEVERAL, layout: { x: all.x, y: all.y, w: all.w, h: all.h } } }; }
    const section = sectionNow(), mates = section ? null : sectionAt(selectedModuleId);
    // (v24323: one thing of it is picked: a thin line round the others, so that it is
    // seen what moves with it, and what a part that was taken apart is made of)
    if (mates) return { ids: partsOf(mates.id).filter(function (part) { return part.id !== selectedModuleId; }).map(function (part) { return part.id; }) };
    if (!section) return null;
    const parts = partsOf(section.id), box = rowOf(parts);
    return { ids: parts.map(function (part) { return part.id; }), frame: { id: SECTION_KEY + section.id, layout: { x: box.x, y: box.y, w: box.w, h: box.h } } };
  }

  /* choosing what goes together */

  function mayJoin(part) { return part.enabled !== false; }
  function startChoosing(ids, into) {
    if (!into && (documentModel.sections || []).length >= Schema.SECTIONS_MOST) { toast('This screen has ' + Schema.SECTIONS_MOST + ' sections. Let one go first.'); return; }
    choosing = { ids: ids, into: into || '', from: selectedModuleId };
    selectedModuleId = null;
    renderCanvas(); renderEasyPanel(true);
  }
  // from one thing: with the rest of its section, when it is in one
  function chooseWith(part) {
    startChoosing(part.section ? partsOf(part.section).map(function (other) { return other.id; }) : [part.id], part.section);
  }
  function chooseToo(id) {
    const part = effectiveModuleById(id);
    if (!part) return;
    if (!mayJoin(part)) return;
    if (choosing.pick) { choosing.ids = oneMore(choosing.ids, id, false); renderCanvas(); renderEasyPanel(true); return; }
    // one of another section brings the rest of it
    const other = sectionAt(id), all = other && other.id !== choosing.into ? partsOf(other.id).map(function (item) { return item.id; }) : [id];
    const there = all.every(function (one) { return choosing.ids.indexOf(one) !== -1; });
    choosing.ids = choosing.ids.filter(function (one) { return all.indexOf(one) === -1; }).concat(there ? [] : all);
    renderCanvas(); renderEasyPanel(true);
  }
  function stopChoosing() {
    selectedModuleId = choosing.from;
    choosing = null;
    renderCanvas(); renderEasyPanel(true);
  }
  function doneChoosing() {
    if (!choosing || choosing.ids.length < 2) return;
    if (choosing.pick) { const picked = choosing.ids; choosing = null; pickSeveral(picked); return; }
    const id = keepTogether(choosing.ids, choosing.into);
    choosing = null;
    selectedModuleId = SECTION_KEY + id;
    renderCanvas(); renderEasyPanel(true);
    saveDraft('Kept together.');
  }
  function freeSection() {
    let number = 1;
    while (sectionById('s' + number)) number += 1;
    return 's' + number;
  }
  function nameSection(id, name) {
    documentModel.sections = (documentModel.sections || []).concat([{ id: id, name: name || 'Section ' + id.slice(1) }]);
  }
  // A thing is in one section at most: out of another one it leaves that one,
  // and what is hidden of a section whose things all came along comes too.
  function keepTogether(ids, into) {
    const id = into || freeSection(), on = Render.effectiveModules(documentModel, selectedScene).filter(function (part) { return part.enabled !== false; }).map(function (part) { return part.id; });
    const from = documentModel.modules.filter(function (part) { return ids.indexOf(part.id) !== -1 && part.section; }).map(function (part) { return part.section; });
    documentModel.modules.forEach(function (part) {
      const hidden = on.indexOf(part.id) === -1;
      if (ids.indexOf(part.id) !== -1 || hidden && part.section && from.indexOf(part.section) !== -1) part.section = id;
      else if (part.section === id && !hidden) delete part.section;
    });
    if (!sectionById(id)) nameSection(id);
    Schema.tidySections(documentModel);
    return id;
  }
  function takeApart(section) {
    documentModel.modules.forEach(function (part) { if (part.section === section.id) delete part.section; });
    Schema.tidySections(documentModel);
    selectedModuleId = null;
    renderCanvas(); renderEasyPanel(true);
    saveDraft('They no longer move together. Everything stays where it is.');
  }
  // v24323 - ONE PART INTO ITS PIECES (studio-apart.js): each becomes a part of
  // its own and stays where it was, in every look of the screen. They move
  // together until staff let them go. One undo makes them one part again.
  function intoPieces(module) {
    // (v24335: a part that the usual look does not have can only be picked in the
    // look that shows it: there it comes apart, for every look that has it)
    const own = overrideTargetScene() && moduleById(module.id);
    if (own && own.enabled !== false) { toast('Go to the usual look first.'); return; }
    if (own) module = own;
    // (read while the flight waits, whatever moment is on the picture: then every
    // part has its number, and none is smaller for a while)
    const at = function (moment, scene) { const was = previewMoment; previewMoment = moment; try { return Object.assign(renderContext({ scene: scene }), { forPieces: true }); } finally { previewMoment = was; } };
    // (v24331: the words of a gate say more at another moment: room for those too)
    const moments = documentModel.family === 'gids' && isGateFact(module) ? ['boarding', 'final', 'closed', 'cancelled', 'delayed'] : [];
    // (a list first gets a row of its own, as it stands on the picture)
    const row = module.props.row, list = mayOwnRow(module) && !Schema.rowOf(module.type, row);
    if (list) module.props.row = rowAsShown(effectiveModuleById(module.id) || module) || readyRow('line', module);
    // (v24331: the look for a gate with no flight is read with no flight)
    const empty = function (scene) { return isGateFact(module) && momentOfRule((documentModel.scenes.find(function (look) { return look.id === scene; }) || {}).rule) === 'none'; };
    const made = Apart.plan(documentModel, module.id, function (scene) { return empty(scene) ? Object.assign([at('none', scene), at('', scene)], { also: [at('moved', scene)] }) : Object.assign([at('', scene), renderContext({ scene: scene, forPieces: true })], { also: moments.map(function (moment) { return at(moment, scene); }) }); }, document);
    if (!made && list) { if (row === undefined) delete module.props.row; else module.props.row = row; }
    if (!made) { toast('This is one piece already.'); return; }
    if (documentModel.modules.length + made.pieces.length - 1 > PARTS_MOST) { if (list) { if (row === undefined) delete module.props.row; else module.props.row = row; } toast('A screen holds ' + PARTS_MOST + ' things at most. Delete some first.'); return; }
    const whole = {};
    if (module.type === 'airline-brand') looksAll().forEach(function (look) { whole[look] = partIn(look, module.id).props; });
    const name = module.type === 'airline-brand' ? 'Header' : partName(module), ids = Apart.put(documentModel, module.id, made), all = Object.keys(ids).map(function (role) { return ids[role]; });
    const room = !module.section && (documentModel.sections || []).length < Schema.SECTIONS_MOST;
    if (room) {
      const id = freeSection();
      documentModel.modules.forEach(function (part) { if (all.indexOf(part.id) !== -1) part.section = id; });
      nameSection(id, name);
    }
    Schema.tidySections(documentModel);
    // (v24332: on an older gate screen a ready part said a final call: from now on
    // the screen says it by itself where nothing on it does)
    if (documentModel.family === 'gids' && ['gate-flight', 'boarding-state'].indexOf(module.type) !== -1) documentModel.canvas.always = true;
    if (module.type === 'airline-brand') { if (ids.ground) laidFirst(moduleById(ids.ground), whole, made); }
    // (and they turn round with the language, as the part did)
    else if (Schema.turnsRound(module)) {
      const ours = documentModel.modules.filter(function (part) { return all.indexOf(part.id) !== -1; }), reads = module.props.reads || '', now = renderContext({}), way = Schema.bothOf(module.type, module.props, documentModel.family) ? Render.bothWay(now) : now.direction === 'rtl' ? 'rtl' : 'ltr';
      ours.forEach(function (part) { delete part.props.reads; });
      Schema.readsFresh(ours.map(function (part) { return { props: { reads: reads || way + ':g1' } }; }), documentModel).forEach(function (its, index) { ours[index].props.reads = reads || its.props.reads; });
    }
    selectedModuleId = ids.value || ids.list || ids.airline || ids.time || ids.words || ids.picture || all[all.length - 1];
    renderCanvas(); renderEasyPanel();
    saveDraft(room || module.section ? 'Each piece is now its own part. They still move together.' : 'Each piece is now its own part.');
  }
  // v24330 - A HEADER IN PIECES WHOSE AIRLINE, LANGUAGES OR TAB CHANGE. The whole
  // header would put its things in other places then, and so does this one: what
  // still stands where the header had it goes to its new place, and comes or goes
  // as it would there (the logo of the airline). What staff moved, hid or deleted
  // stays as they left it. In every look of the screen.
  const LAID = ['size', 'align', 'halves', 'weight', 'showDate', 'showCounters'], LAID_USUAL = { size: 3.2, align: 'left', halves: 'fits', weight: 700, showDate: true, showCounters: true };
  function headRole(part) { return part.type === 'head-piece' ? Schema.headShows(part.props) : part.type === 'logo' ? 'airport' : part.type === 'box' && isThin(part) ? 'line' : ''; }
  function nearBox(a, b, near) { return ['x', 'y', 'w', 'h'].every(function (key) { return Math.abs(a[key] - b[key]) < near; }); }
  // a place in one box, as it is in another
  function onto(at, from, to) { const w = to.w / from.w, h = to.h / from.h; return tidyBox({ x: to.x + (at.x - from.x) * w, y: to.y + (at.y - from.y) * h, w: at.w * w, h: at.h * h }); }
  function looksAll() { return ['default'].concat((documentModel.scenes || []).map(function (scene) { return scene.id; }).filter(function (id) { return id !== 'default'; })); }
  function partIn(look, id) { return Render.effectiveModules(documentModel, look).find(function (part) { return part.id === id; }); }
  // what stands on it: its own things, and others no larger than it is
  function thingsOn(head) {
    const at = head.layout;
    return documentModel.modules.filter(function (part) {
      const its = part.layout, x = its.x + its.w / 2, y = its.y + its.h / 2;
      return part.type !== 'airline-brand' && x >= at.x && x <= at.x + at.w && y >= at.y && y <= at.y + at.h && its.h <= at.h + 0.5;
    });
  }
  // THE PLACES IT GAVE THEM are kept with the header (props.laid), and never
  // worked out again: another day has another date, another screen other
  // counters, and each would give other places than the ones that were given.
  //   at      where the header stood when its things were laid out on it
  //   to, on  (where they differ from that) where they stand now as one, and the
  //           header under them: staff can make that alone higher, and then move both
  //   side    on which side these languages have its tab; turned: staff chose the other
  //   less    what it was without before it was taken apart
  //   pieces  by what it is: at, off, and its letters (LAID)
  const HEAD_WAYS = [['time', 'showClock'], ['date', 'showDate'], ['counters', 'showCounters'], ['title', 'showTitle']];
  function fourOf(box) { const its = tidyBox(box); return [its.x, its.y, its.w, its.h]; }
  function boxFrom(four) { return { x: four[0], y: four[1], w: four[2], h: four[3] }; }
  function carry(at, from, to) { const w = to.w / from.w, h = to.h / from.h; return { x: to.x + (at.x - from.x) * w, y: to.y + (at.y - from.y) * h, w: at.w * w, h: at.h * h }; }
  // (never lower or narrower than a part can be, round its middle: studio-apart.js placeOf)
  function leastPlace(box, role) {
    const out = Object.assign({}, box);
    if (role !== 'line') [['x', 'w'], ['y', 'h']].forEach(function (way) { if (out[way[1]] < 4) { out[way[0]] -= (4 - out[way[1]]) / 2; out[way[1]] = 4; } });
    return tidyBox(out);
  }
  function smallerLetters(size, by) { return Math.max(1, Math.round(size * by * 1000) / 1000); }
  function lessOf(props) { return HEAD_WAYS.filter(function (pair) { return props[pair[1]] === false; }).map(function (pair) { return pair[0]; }); }
  function headSide(props) { return props.tabSide === 'left' ? 'left' : 'right'; }
  function keepLaid(head, laid) {
    looksAll().forEach(function (look, index) {
      const its = laid[look], kept = { at: fourOf(its.at), side: its.side, pieces: {} };
      if (!nearBox(its.at, its.on, 0.02)) kept.on = fourOf(its.on);
      if (its.turned) kept.turned = true;
      if (its.less.length) kept.less = its.less;
      Object.keys(its.pieces).forEach(function (role) {
        const piece = its.pieces[role], one = kept.pieces[role] = { at: fourOf(piece.layout) };
        if (role === 'ground') { delete kept.pieces[role]; return; }
        if (!piece.enabled) one.off = true;
        LAID.forEach(function (key) { if (piece.props[key] !== undefined) one[key] = piece.props[key]; });
      });
      keepLaidIn(head, look, kept, !index);
    });
  }
  function keepLaidIn(head, look, kept, usual) {
    if (usual) { head.props.laid = kept; return; }
    inLook(look, function () { if (JSON.stringify(kept) === JSON.stringify(head.props.laid)) { if (((overrideTargetScene().overrides || {})[head.id] || {}).props) commitProp(head, 'laid', null); } else commitProp(head, 'laid', kept); });
  }
  // (how the header was just taken apart, as the places to keep)
  function laidFirst(head, whole, made) {
    const laid = {};
    looksAll().forEach(function (look) {
      const at = partIn(look, head.id).layout, its = laid[look] = { at: at, on: at, side: headSide(laidPiece(made, 'ground', look).props), less: lessOf(whole[look]), pieces: {} };
      made.pieces.forEach(function (one) { its.pieces[one.role] = laidPiece(made, one.role, look); });
    });
    keepLaid(head, laid);
  }
  // Those places on the header as it stands in a look now: as large as it is there.
  // (still: the header alone was made another size, and its things stayed)
  function laidThere(head, look, still) {
    const now = partIn(look, head.id), kept = now.props.laid, from = boxFrom(kept.at), stood = kept.to ? boxFrom(kept.to) : from, to = still ? stood : carry(stood, kept.on ? boxFrom(kept.on) : from, now.layout);
    const by = Math.min(to.w / from.w, to.h / from.h), its = { to: to, on: now.layout, side: kept.side, turned: kept.turned === true, less: kept.less || [], pieces: {} };
    Object.keys(kept.pieces).forEach(function (role) {
      const one = kept.pieces[role], props = {};
      LAID.forEach(function (key) { if (one[key] !== undefined) props[key] = one[key]; });
      if (props.size) props.size = smallerLetters(props.size, by);
      its.pieces[role] = { enabled: one.off !== true, layout: leastPlace(onto(boxFrom(one.at), from, to), role), props: props };
    });
    return its;
  }
  // The header as if it had never been taken apart, standing where it did when it
  // was. Where each of its pieces would be, by look.
  function headPlan(was) {
    const head = was.head, gone = was.parts.map(function (part) { return part.id; });
    // (the words staff typed for the counters went along with their piece)
    const typed = function (look) { const its = was.part.counters && partIn(look, was.part.counters.id); return its && its.props.counters; };
    const whole = function (props, look) {
      const out = Object.assign({}, props, typed(look) ? { counters: typed(look) } : {});
      ['bare', 'tabSide', 'laid', 'showDate', 'showCounters', 'showClock', 'showTitle'].forEach(function (key) { delete out[key]; });
      HEAD_WAYS.forEach(function (pair) { if (was.laid[look].less.indexOf(pair[0]) !== -1) out[pair[1]] = false; else if (look !== 'default') out[pair[1]] = true; });
      return out;
    };
    const scenes = (documentModel.scenes || []).map(function (scene) {
      const its = {};
      Object.keys(scene.overrides || {}).forEach(function (id) { if (gone.indexOf(id) === -1) its[id] = scene.overrides[id]; });
      if (scene.id !== 'default' && (its[head.id] || was.laid[scene.id].less.join() !== was.laid.default.less.join())) its[head.id] = Object.assign({}, its[head.id], { layout: undefined, props: whole((its[head.id] || {}).props, scene.id) });
      return Object.assign({}, scene, { overrides: its });
    });
    const modules = documentModel.modules.filter(function (part) { return gone.indexOf(part.id) === -1; }).map(function (part) { return part === head ? Object.assign({}, part, { enabled: true, layout: was.at, props: whole(part.props, 'default') }) : part; });
    return Apart.plan(Object.assign({}, documentModel, { scenes: scenes, modules: modules }), head.id, function (scene) { return [Object.assign(renderContext({ scene: scene }), { forPieces: true })]; }, document);
  }
  function laidPiece(plan, role, look) {
    const piece = plan.pieces.find(function (one) { return one.role === role; }), its = piece && (plan.looks[look] || {})[role] || {};
    return piece ? { type: piece.type, enabled: its.enabled === undefined ? piece.enabled !== false : its.enabled, layout: its.layout || piece.layout, props: Object.assign({}, piece.props, its.props) } : null;
  }
  // the same on the header as it stands now: as large, and the other way round
  // where staff chose the other side for its tab
  function laidNow(was, plan) {
    const out = {};
    looksAll().forEach(function (look) {
      const now = partIn(look, was.head.id), from = was.at, to = was.laid[look].to, by = Math.min(to.w / from.w, to.h / from.h), ground = laidPiece(plan, 'ground', look);
      const turned = headSide(ground.props) !== headSide(now.props), its = out[look] = { at: to, on: now.layout, side: headSide(ground.props), turned: turned, less: was.laid[look].less, pieces: {} };
      plan.pieces.forEach(function (one) {
        const piece = laidPiece(plan, one.role, look), at = piece.layout;
        piece.layout = leastPlace(onto(turned ? { x: from.x * 2 + from.w - at.x - at.w, y: at.y, w: at.w, h: at.h } : at, from, to), one.role);
        if (turned && piece.props.align && piece.props.align !== 'center') piece.props.align = piece.props.align === 'left' ? 'right' : 'left';
        if (piece.props.size) piece.props.size = smallerLetters(piece.props.size, by);
        its.pieces[one.role] = piece;
      });
    });
    return out;
  }
  // Does a piece stand where the header had it? One that was made smaller with it
  // has a place that is never lower than 4: its middle and its letters say it then.
  function standsStill(now, old) {
    const a = now.layout, b = old.layout, size = old.props.size, alike = function (key) { return Math.abs(a[key] - b[key]) < 0.3 || a[key] < 4.01 && b[key] < 4.01; };
    const middle = Math.abs(a.x + a.w / 2 - b.x - b.w / 2) < 0.25 && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < 0.25 && alike('w');
    return middle && (alike('h') || !!size && a.h >= 3.99 && b.h < 8 && Math.abs((now.props.size || LAID_USUAL.size) / size - 1) < 0.02);
  }
  // (read before the change: which of them still stand where the header had them)
  function headLaid(head) {
    if (!head.props.laid) return null;
    const parts = thingsOn(head), was = { head: head, parts: parts, at: boxFrom(head.props.laid.at), laid: {}, part: {}, roles: [] };
    const stands = function (look, laid, role) { return parts.find(function (part) { return headRole(part) === role && standsStill(partIn(look, part.id), laid.pieces[role]); }); };
    looksAll().forEach(function (look) {
      const went = laidThere(head, look, false), stayed = laidThere(head, look, true), many = function (laid) { return Object.keys(laid.pieces).filter(function (role) { return stands(look, laid, role); }).length; };
      const laid = was.laid[look] = many(stayed) > many(went) ? stayed : went;
      Object.keys(laid.pieces).forEach(function (role) {
        if (was.roles.indexOf(role) === -1) was.roles.push(role);
        if (!was.part[role] && stands(look, laid, role)) was.part[role] = stands(look, laid, role);
      });
    });
    was.roles.forEach(function (role) { const any = was.part[role] || parts.find(function (part) { return headRole(part) === role; }); if (any) was.part[role] = any; });
    return was;
  }
  // After every change: the header that was moved, or made another size with its
  // things or without them, is known where it is now.
  function headsFollowed() {
    if (documentModel.family !== 'checkin') return;
    documentModel.modules.filter(isBareHeader).forEach(function (head) {
      const looks = looksAll(), stood = function (look) { const its = partIn(look, head.id), kept = its.props.laid; return !kept || nearBox(its.layout, boxFrom(kept.on || kept.at), 0.02); };
      if (looks.every(stood)) return;
      const was = headLaid(head), all = {};
      if (!was) return;
      looks.forEach(function (look) { const its = was.laid[look]; all[look] = Object.assign({}, partIn(look, head.id).props.laid, { to: fourOf(its.to), on: fourOf(its.on) }); });
      looks.forEach(function (look, index) { keepLaidIn(head, look, all[look], !index); });
    });
  }
  // (and its letters are here, in every thickness a header has, before it is laid
  // out with them; a typeface that does not come is not waited for)
  // (of two pressed one after the other the last one counts)
  let lettersAsked = 0;
  function withLetters(font, then) {
    const mine = ++lettersAsked;
    const family = (Render.deskLetters(Object.assign({}, renderContext(), { canvas: Object.assign({}, documentModel.canvas, { font: font || undefined }) })).match(/'[^']+'/g) || ['serif']).join(','), all = [500, 600, 700, 800, 900].map(function (weight) { return weight + ' 40px ' + family; });
    if (!document.fonts || all.every(function (one) { return document.fonts.check(one); })) { then(); return; }
    let went = false;
    const go = function () { if (!went) { went = true; if (mine === lettersAsked) then(); } };
    setTimeout(go, 4000);
    Promise.all(all.map(function (one) { return document.fonts.load(one); })).then(go, go);
  }
  function asOneHead(change) {
    const was = documentModel.family === 'checkin' ? documentModel.modules.filter(isBareHeader).map(headLaid).filter(Boolean) : [];
    change();
    was.forEach(layAgain);
  }
  function layAgain(was) {
    const head = was.head, plan = documentModel.modules.indexOf(head) === -1 ? null : headPlan(was);
    if (!plan) return;
    // (a tab that stood where these languages have it goes on doing so)
    looksAll().forEach(function (look) {
      const side = headSide(laidPiece(plan, 'ground', look).props), old = was.laid[look];
      if (!old.turned && old.side !== side) inLook(look, function () { commitChoice(head, 'tabSide', side, 'right'); });
    });
    const now = laidNow(was, plan), looks = looksAll(), unfit = [], roles = plan.pieces.map(function (one) { return one.role; }).filter(function (role) { return role !== 'ground'; });
    // (what goes makes room for what comes)
    was.roles.filter(function (role) { return roles.indexOf(role) === -1; }).concat(roles).forEach(function (role) {
      const part = was.part[role], old = function (look) { return was.laid[look].pieces[role] || null; }, next = function (look) { return now[look].pieces[role] || null; };
      if (!part) {
        // (what found no room is not kept as a thing it has: it comes when there is)
        if (was.roles.indexOf(role) === -1 && !comesNew(was, role, looks, next)) { unfit.push(role); looks.forEach(function (look) { delete now[look].pieces[role]; }); }
        return;
      }
      const own = looks.map(function (look) { return laidAgain(partIn(look, part.id), old(look), next(look)); });
      if (own.every(function (its) { return its.gone; })) { dropPart(part.id); if (selectedModuleId === part.id) selectedModuleId = head.id; return; }
      keepLooks(part, looks, own);
    });
    keepLaid(head, now);
    Schema.tidySections(documentModel);
    if (unfit.length) setTimeout(function () { toast('A screen holds ' + PARTS_MOST + ' things at most. ' + notFit(unfit)); }, 0);
  }
  function notFit(roles) {
    const said = roles.map(function (role) { return 'the ' + ({ airline: 'airline', airport: 'airport logo', sign: 'ticket sign', title: 'word Check-in', time: 'clock' }[role] || role); });
    const all = said.length > 1 ? said.slice(0, -1).join(', ') + ' and ' + said[said.length - 1] : said[0];
    return all.charAt(0).toUpperCase() + all.slice(1) + ' did not fit.';
  }
  function laidAgain(now, old, next) {
    const out = { enabled: now.enabled !== false, layout: now.layout, props: Object.assign({}, now.props) }, still = old ? standsStill(now, old) : !out.enabled;
    if (!still) return out;
    if (!next) return Object.assign(out, { enabled: false, gone: true });
    if (!old || old.enabled === out.enabled) out.enabled = next.enabled;
    out.layout = next.layout;
    LAID.forEach(function (key) {
      const was = old ? old.props[key] : undefined, its = out.props[key];
      if (old && !(was === its || typeof was === 'number' && typeof its === 'number' && Math.abs(was - its) < Math.max(0.02, was * 0.02))) return;
      if (next.props[key] === undefined) delete out.props[key]; else out.props[key] = next.props[key];
    });
    return out;
  }
  // a part as it is to be in the usual look (the first) and in every other
  function keepLooks(part, looks, own) {
    const usual = own[0];
    part.enabled = usual.enabled; part.layout = usual.layout;
    LAID.forEach(function (key) { if (usual.props[key] === undefined) delete part.props[key]; else part.props[key] = usual.props[key]; });
    looks.slice(1).forEach(function (look, index) {
      const its = own[index + 1];
      inLook(look, function () {
        commitEnabled(part, its.enabled);
        const entry = overrideEntry(part.id);
        if (nearBox(its.layout, usual.layout, 0.05)) delete entry.layout; else entry.layout = its.layout;
        LAID.forEach(function (key) { commitProp(part, key, its.props[key] === usual.props[key] ? null : its.props[key] === undefined ? LAID_USUAL[key] : its.props[key]); });
        const left = overrideEntry(part.id);
        if (!Object.keys(left).length) clearOverride(part.id);
      });
    });
  }
  // A thing the header has now and did not have before, over the others of it, in
  // the looks the header is in. One staff added before that is taken for it: to
  // its own place in each look where it is still in the middle, else where they
  // put it. Says whether it is there.
  function comesNew(was, role, looks, next) {
    const there = was.parts.find(function (part) { return headRole(part) === role && documentModel.modules.indexOf(part) !== -1; });
    const own = looks.map(function (look) { const its = next(look); return its ? Object.assign({}, its, { enabled: its.enabled && partIn(look, was.head.id).enabled !== false }) : { type: '', enabled: false, layout: null, props: {} }; });
    const made = own.find(function (its) { return its.layout; });
    own.forEach(function (its) { if (!its.layout) its.layout = made.layout; });
    if (there) {
      const stands = looks.map(function (look) { return nearBox(partIn(look, there.id).layout, middleSpot(partIn(look, was.head.id).layout, role).layout, 0.3); });
      if (stands.some(Boolean)) keepLooks(there, looks, looks.map(function (look, index) { const its = partIn(look, there.id); return stands[index] ? own[index] : { enabled: its.enabled !== false, layout: its.layout, props: Object.assign({}, its.props) }; }));
      return true;
    }
    if (documentModel.modules.length >= PARTS_MOST) return false;
    const part = Schema.normalizeModule(Object.assign({ type: made.type, enabled: own[0].enabled, order: topOrder(), props: JSON.parse(JSON.stringify(made.props)), layout: made.layout }, was.head.section ? { section: was.head.section } : {}), documentModel.family, documentModel.modules.length);
    const order = inOrder(documentModel.modules), last = Math.max.apply(null, [was.head].concat(was.parts).map(function (one) { return order.indexOf(one); }));
    order.splice(last + 1, 0, part);
    order.forEach(function (one, index) { one.order = index; });
    documentModel.modules.push(part);
    keepLooks(part, looks, own);
    return true;
  }
  function middleSpot(at, role) {
    const size = role === 'sign' ? { w: 5, h: at.h * 0.5 } : role === 'airport' ? { w: 12, h: at.h * 0.6 } : { w: 24, h: at.h * 0.4 };
    return { layout: tidyBox({ x: at.x + (at.w - size.w) / 2, y: at.y + (at.h - size.h) / 2, w: size.w, h: size.h }), props: role === 'airline' ? { align: 'center' } : { align: 'center', size: 2 } };
  }
  // Where a thing of the header stands on one in pieces that is on the picture,
  // or null where there is none: in its own place, or where that is taken or the
  // header has none for it, in the middle of it.
  function headSpot(role) {
    const head = onPicture(placed()).find(isBareHeader), look = overrideTargetScene(), was = head && headLaid(moduleById(head.id));
    if (!head) return null;
    const there = onPicture(placed()).filter(function (part) { return headRole(part) === role; }), its = was && was.laid[look ? look.id : 'default'].pieces[role];
    return Object.assign(its && !there.some(function (part) { return nearBox(part.layout, its.layout, 0.5); }) ? { layout: its.layout, props: its.props } : middleSpot(head.layout, role), { section: head.section });
  }
  // what a part is of the one it was taken from, where it is not the main thing of it
  function pieceOfIt(props) {
    const only = Schema.pieceOnly(props), its = THINGS[props.shows || 'desk'] || {};
    return its[only] || { title: 'Title', under: 'Small words', icon: 'Picture' }[only] || '';
  }
  function isDateAlone(module) { return module.type === 'clock' && module.props.showTime === false && documentModel.family !== 'checkin'; }

  /* moving and sizing it: one change for all its things, { by, x, y, dx, dy }:
     `by` times as big seen from the point x, y, then moved by dx, dy */

  // how big the letters of a part are, where it has a size of its own (a clock
  // on a check-in screen that has none is as big as its place)
  function lettersOf(part) {
    const usual = { text: 2, clock: documentModel.family === 'checkin' ? 0 : 3.2, 'flight-piece': 4, 'head-piece': 3.2, 'checkin-steps': isDeskPiece(part) ? 2 : 0 }[part.type];
    return usual === undefined || isHeadArt(part) || isLogoPiece(part) || isGatePiece(part) || isArtPiece(part) ? 0 : Number(part.props.size) || usual;
  }
  // v24328 - another height of its letters. The date of a clock, 22 px of every
  // screen until then, goes along with the time from there on.
  function commitSize(module, size) {
    const its = effectiveModuleById(module.id) || module, was = lettersOf(its);
    if (module.type === 'clock' && was && documentModel.family !== 'checkin' && its.props.showDate !== false && its.props.showTime !== false && !its.props.dateShare) commitProp(module, 'dateShare', Math.round(Math.min(1, Math.max(0.1, 2200 / documentModel.canvas.width / was)) * 1000) / 1000);
    commitProp(module, 'size', size);
  }
  // (v24325: the line round it and its corners too)
  function frameTimes(part, by) {
    const its = Schema.frameOf(part.type, part.props), two = function (number) { return Math.round(number * 100) / 100; };
    return its && Object.assign({}, its, its.line ? { line: two(Math.min(Schema.FRAME.line, Math.max(0.05, its.line * by))) } : {}, its.round ? { round: two(Math.min(Schema.FRAME.round, its.round * by)) } : {});
  }
  function insetOf(part) { return moduleKeepsSafe(part) && documentModel.canvas.safeArea ? SAFE_INSET : 0; }
  // a part after such a change: its place, and its letters and round corners in proportion
  function carried(part, change) {
    const at = part.layout, by = change.by, to = { x: change.x + (at.x - change.x) * by + change.dx, y: change.y + (at.y - change.y) * by + change.dy, w: at.w * by, h: at.h * by }, letters = by === 1 ? 0 : lettersOf(part);
    // (the place of a line of words is never lower than a part can be: its words
    // go on getting smaller in the middle of it)
    if (letters) [['x', 'w'], ['y', 'h']].forEach(function (way) { if (to[way[1]] < 4) { to[way[0]] -= (4 - to[way[1]]) / 2; to[way[1]] = 4; } });
    const out = { id: part.id, layout: tidyBox(to) };
    if (by === 1) return out;
    const round = Number(part.props.radius) || 0;
    if (letters) out.size = Math.round(Math.min(Schema.lettersMost(part.props), Math.max(1, letters * by)) * 100) / 100;
    if (round) out.radius = Math.round(Math.min(20, round * by) * 100) / 100;
    const frame = frameTimes(part, by);
    if (frame) out.frame = frame;
    return out;
  }
  // as far as every one of them stays on the picture
  function movedBy(parts, dx, dy) {
    const most = function (way, at, size) {
      const low = Math.max.apply(null, parts.map(function (part) { return Math.min(0, insetOf(part) - part.layout[at]); }));
      const high = Math.min.apply(null, parts.map(function (part) { return Math.max(0, 100 - insetOf(part) - part.layout[at] - part.layout[size]); }));
      return Math.min(high, Math.max(low, way));
    };
    return { by: 1, x: 0, y: 0, dx: most(dx, 'x', 'w'), dy: most(dy, 'y', 'h') };
  }
  // `times` as big from the corner across the one that is pulled (handle), or
  // round its middle: never out of the picture, and never with a part or
  // letters smaller or bigger than they can be, so all stays in proportion.
  function sizedBy(parts, times, handle) {
    const box = rowOf(parts), x = !handle ? box.x + box.w / 2 : /w/.test(handle) ? box.x + box.w : box.x, y = !handle ? box.y + box.h / 2 : /n/.test(handle) ? box.y + box.h : box.y;
    const edge = Math.max.apply(null, parts.map(insetOf));
    let least = 0, most = handle ? Infinity : Math.min((100 - edge * 2) / box.w, (100 - edge * 2) / box.h);
    parts.forEach(function (part) {
      const at = part.layout, inset = insetOf(part), letters = lettersOf(part);
      least = letters ? Math.max(least, 1 / letters) : Math.max(least, Schema.leastSide(part.type) / at.w, Schema.leastSide(part.type) / at.h);
      if (letters) most = Math.min(most, Schema.lettersMost(part.props) / letters);
      if (handle) [[x, at.x], [x, at.x + at.w], [y, at.y], [y, at.y + at.h]].forEach(function (pair) {
        const from = pair[0], far = pair[1] - from;
        if (Math.abs(far) > 0.01) most = Math.min(most, far > 0 ? (100 - inset - from) / far : (from - inset) / -far);
      });
    });
    const change = { by: Math.min(Math.max(1, most), Math.max(Math.min(1, least), times)), x: x, y: y, dx: 0, dy: 0 };
    // (pulled by a corner too: the place of a small line of words stays 4 high)
    const now = parts.map(function (part) { return Object.assign({ inset: insetOf(part) }, carried(part, change).layout); });
    const back = function (at, size) {
      const low = Math.max.apply(null, now.map(function (box) { return box.inset - box[at]; })), high = Math.max.apply(null, now.map(function (box) { return box[at] + box[size] - 100 + box.inset; }));
      return low > 0.005 ? low : high > 0.005 ? -high : 0;
    };
    change.dx = back('x', 'w'); change.dy = back('y', 'h');
    return change;
  }
  // Kept in the look on the picture. In the usual look what is hidden goes
  // along, so that the section is whole again when it is shown.
  function commitSection(section, change) { commitAll(partsOf(section.id, !overrideTargetScene()), change); }
  function commitAll(parts, change) {
    parts.forEach(function (part) {
      const module = moduleById(part.id), to = carried(part, change);
      commitLayout(module, part.enabled === false ? clampLayout(to.layout, moduleKeepsSafe(module), module) : to.layout);
      if (to.size) commitSize(module, to.size);
      if (to.radius) commitProp(module, 'radius', to.radius);
      if (to.frame) commitProp(module, 'frame', to.frame);
    });
  }
  function changesNothing(change) { return Math.abs(change.by - 1) < 0.004 && Math.abs(change.dx) < 0.005 && Math.abs(change.dy) < 0.005; }
  // v24323 - A PART TAKEN FROM ANOTHER has letters of any size: a step bigger or
  // smaller each time, on the same line, from the side it is lined up on
  // a part as it stands in the look on the picture, to put it back so
  function asItStands(module) {
    const look = overrideTargetScene(), entry = look && (look.overrides || {})[module.id], of = look ? entry : module;
    const was = of && Object.assign({}, of, of.props ? { props: Object.assign({}, of.props) } : {});
    return function () {
      if (!look) { module.layout = was.layout; module.props = was.props; } else if (was) look.overrides[module.id] = was; else delete look.overrides[module.id];
    };
  }
  // (0 where only its name stands, for a flight that has nothing to show in it)
  function lettersSeen(id) { const its = '#studioCanvas .canvas-module[data-module-id="' + id + '"] ', words = $(its + '.fx-piece-none') ? null : $(its + '[data-fit]'); return words ? parseFloat(getComputedStyle(words).fontSize) || 0 : 0; }
  function growPart(part, bigger) {
    const module = moduleById(part.id), at = part.layout, room = 100 - 2 * insetOf(part), letters = lettersOf(part), align = part.props.align;
    const putBack = asItStands(module), seen = lettersSeen(part.id), no = function () { toast(bigger ? 'It is as big as it can be.' : 'It is as small as it can be.'); };
    const by = Math.max(1 / letters, Math.min(bigger ? 1.1 : 1 / 1.1, Schema.lettersMost(part.props) / letters));
    if (Math.abs(by - 1) < 0.004) { no(); return; }
    const w = Math.max(4, Math.min(Math.max(room, at.w), at.w * by)), h = Math.max(4, Math.min(Math.max(room, at.h), at.h * by));
    commitLayout(module, clampLayout(tidyBox({ x: at.x + (at.w - w) * (align === 'center' ? 0.5 : align === 'right' ? 1 : 0), y: at.y + (at.h - h) / 2, w: w, h: h }), moduleKeepsSafe(module)));
    commitProp(module, 'size', Math.round(letters * by * 100) / 100);
    renderCanvas();
    // (its place ends at the edge of the screen, and the words fill it: seen on
    // the picture, for how wide they are nobody else knows)
    if (bigger && seen && (at.w * by > w + 0.01 || at.h * by > h + 0.01) && lettersSeen(part.id) < seen * 1.03) { putBack(); renderCanvas(); no(); return; }
    renderEasyPanel(true);
    saveDraft();
  }
  function growSection(section, bigger) { growAll(partsOf(section.id), bigger); }
  function growAll(parts, bigger) {
    const change = sizedBy(parts, bigger ? 1.1 : 1 / 1.1, '');
    if (Math.abs(change.by - 1) < 0.004) { toast(bigger ? 'It is as big as it can be.' : 'It is as small as it can be.'); return; }
    commitAll(withHidden(parts), change);
    renderCanvas(); renderEasyPanel(true);
    saveDraft();
  }
  function sectionKeys(event, section) { allKeys(event, partsOf(section.id), function () { copySection(section); }, function () { removeSection(section); }); }
  function allKeys(event, parts, copy, remove) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') { event.preventDefault(); copy(); return; }
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove(); return; }
    const step = event.shiftKey ? 2 : 0.5, way = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!way) return;
    event.preventDefault();
    const change = movedBy(parts, way[0], way[1]);
    if (changesNothing(change)) { toast('It is at the edge of the screen already.'); return; }
    commitAll(withHidden(parts), change);
    renderCanvas(); renderEasyPanel();
    saveDraft();
  }

  // while the hand moves it: the change so far, with the same help lines as a part
  function sectionPointer(event) {
    const rect = ($('#studioCanvas .cm-room') || $('#studioCanvas')).getBoundingClientRect(), origin = pointerState.origin, parts = pointerState.parts;
    const deltaX = (event.clientX - pointerState.startX) / rect.width * 100, deltaY = (event.clientY - pointerState.startY) / rect.height * 100;
    pointerState.guides = null;
    if (pointerState.mode !== 'drag') {
      const handle = pointerState.handle, wide = snap(origin.w + (/w/.test(handle) ? -deltaX : deltaX)), high = snap(origin.h + (/n/.test(handle) ? -deltaY : deltaY));
      return sizedBy(parts, Math.max(wide / origin.w, high / origin.h), handle);
    }
    const ids = parts.map(function (part) { return part.id; }), x = snap(origin.x + deltaX), y = snap(origin.y + deltaY);
    const guideX = pullToGuide(x, origin.w, 'x', ids), guideY = pullToGuide(y, origin.h, 'y', ids);
    pointerState.guides = { x: guideX ? guideX.line : null, y: guideY ? guideY.line : null };
    return movedBy(parts, (guideX ? guideX.start : x) - origin.x, (guideY ? guideY.start : y) - origin.y);
  }
  // (grown as a picture of itself while it is pulled, letters and all; drawn
  // anew when it is let go)
  function drawSection(change) {
    const place = function (element, box) { ['left', 'top', 'width', 'height'].forEach(function (side, index) { element.style[side] = box[['x', 'y', 'w', 'h'][index]] + '%'; }); };
    const now = pointerState.parts.map(function (part) {
      const at = part.layout, to = carried(part, change).layout;
      $$('#studioCanvas .canvas-module[data-module-id="' + part.id + '"]').forEach(function (element) {
        if (change.by === 1) { place(element, to); return; }
        element.style.transformOrigin = (change.x - at.x) / at.w * 100 + '% ' + (change.y - at.y) / at.h * 100 + '%';
        element.style.transform = 'scale(' + change.by + ')';
      });
      $$('#studioCanvas .cm-mark[data-mark="' + part.id + '"]').forEach(function (element) { place(element, to); });
      return { layout: to };
    });
    $$('#studioCanvas .cm-frame').forEach(function (element) { place(element, rowOf(now)); });
  }

  /* copied, hidden, deleted as one */

  // the most things a screen holds (the server's number)
  const PARTS_MOST = 60, PICTURES_MOST = 'Eight parts can have a picture. Take one off first.';
  function roomFor(count, sections) {
    if (documentModel.modules.length + count > PARTS_MOST) { toast('A screen holds ' + PARTS_MOST + ' things at most. Delete some first.'); return false; }
    const more = sections === undefined ? (count > 1 ? 1 : 0) : sections;
    if (more && (documentModel.sections || []).length + more > Schema.SECTIONS_MOST) { toast('This screen has ' + Schema.SECTIONS_MOST + ' sections. Let one go first.'); return false; }
    return true;
  }
  // (v24322: and the most parts with a picture behind them)
  function roomForPictures(parts) {
    const more = parts.filter(function (part) { const its = Schema.behindOf(part.type, part.props); return !!its && !!its.picture; }).length;
    if (!more || Schema.behindPictures(documentModel).length + more <= Schema.BEHIND.pictures) return true;
    toast(PICTURES_MOST);
    return false;
  }
  // things made smaller, in proportion, until they stand in a place
  function fittedIn(parts, box) {
    const all = rowOf(parts), by = Math.min(1, box.w / all.w, box.h / all.h);
    const change = { by: by, x: all.x, y: all.y, dx: box.x + (box.w - all.w * by) / 2 - all.x, dy: box.y + (box.h - all.h * by) / 2 - all.y };
    return parts.map(function (part) { return afterChange(part, change); });
  }
  function afterChange(part, change) {
    const to = carried(part, change);
    return Object.assign({}, part, { layout: to.layout, props: Object.assign({}, part.props, to.size ? { size: to.size } : {}, to.radius ? { radius: to.radius } : {}, to.frame ? { frame: to.frame } : {}) });
  }
  function putNew(parts, sectionOf) {
    const look = overrideTargetScene(), order = topOrder(), here = airlinesIn();
    const all = Schema.readsFresh(parts, documentModel).map(function (part, index) {
      const module = Schema.normalizeModule({ type: part.type, enabled: !look, order: order + index, props: JSON.parse(JSON.stringify(part.props)), layout: part.layout, section: sectionOf(part) }, documentModel.family, order + index);
      documentModel.modules.push(module);
      // made in another look, it stands in that look only
      if (look) (look.overrides = look.overrides || {})[module.id] = { enabled: true };
      return module;
    });
    takesAirline(all, here);
    return all;
  }
  // new parts on the picture, kept together; one alone stands by itself
  function putTogether(parts, name) {
    const id = parts.length > 1 ? freeSection() : '', made = putNew(parts, function () { return id; });
    if (id) { nameSection(id, name); Schema.tidySections(documentModel); }
    selectedModuleId = id ? SECTION_KEY + id : made[0].id;
    renderCanvas(); renderEasyPanel(true);
  }
  function inOrder(parts) { return parts.slice().sort(function (a, b) { return a.order - b.order; }); }
  // "Top line", then "Top line 2" and "Top line 3", whichever of them is
  // copied; one that nobody named gets the number of its own, as a new one does
  function copyName(name) {
    if (/^Section \d+$/.test(name)) return '';
    const names = (documentModel.sections || []).map(function (other) { return other.name; }), numbered = /^(.*\S) \d+$/.exec(name);
    const first = (numbered && names.indexOf(numbered[1]) !== -1 ? numbered[1] : name).slice(0, 36).trim();
    return freshName(first, names.concat(first));
  }
  function copySection(section) {
    const parts = inOrder(partsOf(section.id)), copies = roomFor(parts.length) && roomForPictures(parts) && besideThem(parts);
    if (!copies) return;
    putTogether(copies, copyName(section.name));
    saveDraft('Copied.');
  }
  // where copies of them stand: a little lower, or where a check-in screen makes room
  function besideThem(parts) {
    if (makesRoom() && roomGivers(placed()).length) return roomMade(parts);
    const down = movedBy(parts, 2, 2), change = changesNothing(down) ? movedBy(parts, -2, -2) : down;
    return parts.map(function (part) { return afterChange(part, change); });
  }
  function roomMade(parts) {
    const room = checkinRoom(placed(), 'image');
    if (!room) { toast(NO_ROOM); return null; }
    moveAll(room.moves);
    return fittedIn(parts, room.layout);
  }
  // the rest of a check-in screen takes their place, as for one part (closeUp):
  // the whole of the row they stood in, which they seldom fill
  function closeUpAll(parts) {
    if (!makesRoom()) return;
    const ids = parts.map(function (part) { return part.id; }), rest = placed().filter(function (part) { return ids.indexOf(part.id) === -1; });
    moveAll(checkinClose(rest, { type: 'section', layout: rowRound(rowOf(parts), onPicture(rest).map(function (part) { return part.layout; })) }));
  }
  function rowRound(gone, others) {
    const own = { x: gone.x, y: gone.y, w: gone.w, h: gone.h }, end = gone.y + gone.h, near = 0.3;
    const beside = others.filter(function (box) { return box.y < end - near && gone.y < box.y + box.h - near; });
    if (beside.length > 1) return own;
    if (beside.length) {
      const box = beside[0], right = box.x + box.w <= gone.x + near, left = gone.x + gone.w <= box.x + near;
      if (!right && !left || gone.y < box.y - near || end > box.y + box.h + near) return own;
      return right ? { x: box.x + box.w + 1, y: box.y, w: 97 - box.x - box.w, h: box.h } : { x: 2, y: box.y, w: box.x - 3, h: box.h };
    }
    // alone in its row: from the one above it to the one under it
    const above = others.map(function (box) { return box.y + box.h; }).filter(function (y) { return y <= gone.y + near; });
    const under = others.map(function (box) { return box.y; }).filter(function (y) { return y >= end - near; });
    const top = above.length ? Math.min(gone.y, Math.max.apply(null, above) + 2) : gone.y, bottom = under.length ? Math.max(end, Math.min.apply(null, under) - 2) : end;
    return { x: 2, y: top, w: 96, h: bottom - top };
  }
  function hideSection(section) { hideAll([partsOf(section.id)]); }
  // (group by group: on a check-in screen the rest takes the place of each)
  function hideAll(groups) {
    groups.forEach(function (group) {
      closeUpAll(group.map(function (part) { return effectiveModuleById(part.id); }));
      group.forEach(function (part) { commitEnabled(moduleById(part.id), false); });
    });
    selectedModuleId = null;
    renderCanvas(); renderEasyPanel(true);
    saveDraft(groups.length > 1 ? 'Hidden. Show them again under “Not on the picture”.' : 'Hidden. Show it again under “Not on the picture”.');
  }
  // In another look what the usual look has goes from that look only, and what
  // was made in that look is deleted, as for one part (removeModule).
  function removeSection(section) { removeAll([partsOf(section.id)]); }
  function removeAll(groups) {
    const look = overrideTargetScene();
    const stays = function (part) { return !!look && (moduleById(part.id).enabled !== false || inOtherLook(part.id, look)); };
    let hidden = 0;
    groups.forEach(function (group) {
      const parts = withHidden(group);
      hidden += parts.filter(stays).length;
      closeUpAll(group.map(function (part) { return effectiveModuleById(part.id); }));
      parts.forEach(function (part) { if (stays(part)) commitEnabled(moduleById(part.id), false); else dropPart(part.id); });
    });
    Schema.tidySections(documentModel);
    selectedModuleId = null;
    renderCanvas(); renderEasyPanel(true);
    saveDraft(hidden ? 'Hidden in “' + lookName(look) + '” only.' : 'Deleted. Undo brings it back.');
  }
  // "Not on the picture" > Show, for a whole section
  function showSectionAgain(ids) {
    const parts = Render.effectiveModules(documentModel, selectedScene).filter(function (part) { return ids.indexOf(part.id) !== -1; }), box = rowOf(parts);
    const taken = makesRoom() && onPicture(placed()).some(function (part) { return boxesMeet(part.layout, box); }), room = taken ? checkinRoom(placed(), 'image') : null;
    if (taken && !room && roomGivers(placed()).length) { toast(NO_ROOM); return false; }
    if (room) moveAll(room.moves);
    (room ? fittedIn(parts, room.layout) : parts).forEach(function (part) {
      const module = moduleById(part.id);
      if (room) { commitLayout(module, part.layout); if (part.props.size) commitSize(module, part.props.size); ['radius', 'frame'].forEach(function (key) { if (part.props[key]) commitProp(module, key, part.props[key]); }); }
      commitEnabled(module, true);
    });
    selectedModuleId = SECTION_KEY + moduleById(ids[0]).section;
    return true;
  }

  /* ── SEVERAL THINGS AT ONCE (v24326) ───────────────────────────────────
     Shift and a click, or a frame drawn round them, picks several. They move
     and grow as one, are lined up with each other, get equal gaps, one size or
     one colour. Nothing of it is kept in the design: it is only what is in the
     hand. What is kept together counts as one of them, unless all that is
     picked is of one section: then its things are lined up inside it. */

  const SEVERAL = 'several:';
  let several = [];
  function severalNow() {
    if (selectedModuleId !== SEVERAL) return null;
    const parts = Render.effectiveModules(documentModel, selectedScene).filter(function (part) { return part.enabled !== false && several.indexOf(part.id) !== -1; });
    return parts.length > 1 ? parts : null;
  }
  // all that is picked, whatever it is
  function pickedParts() {
    const section = sectionNow(), one = selectedModule() && effectiveModuleById(selectedModuleId);
    return severalNow() || (section ? partsOf(section.id) : one && one.enabled !== false ? [one] : []);
  }
  function idsOf(parts) { return parts.map(function (part) { return part.id; }); }
  // are they things of one section, and not the whole of it?
  function insideOne(ids) {
    const section = ids.length ? sectionAt(ids[0]) : null, all = section ? idsOf(partsOf(section.id)) : [];
    return section && ids.length < all.length && ids.every(function (id) { return all.indexOf(id) !== -1; }) ? section : null;
  }
  function withTheirs(ids) {
    const out = [];
    ids.forEach(function (id) { const section = sectionAt(id); (section ? idsOf(partsOf(section.id)) : [id]).forEach(function (one) { if (out.indexOf(one) === -1) out.push(one); }); });
    return out;
  }
  // One more, or one less. A thing of a section comes with the rest of it, but
  // for who is picking inside that section (whole: all of it is picked as one).
  function oneMore(ids, id, whole) {
    const section = sectionAt(id), its = section ? idsOf(partsOf(section.id)) : [id];
    const inside = section && !whole && ids.length > 0 && ids.every(function (one) { return its.indexOf(one) !== -1; });
    const all = inside ? [id] : its, there = all.every(function (one) { return ids.indexOf(one) !== -1; });
    const left = ids.filter(function (one) { return all.indexOf(one) === -1; });
    return there ? left : inside ? left.concat(all) : withTheirs(left.concat(all));
  }
  function pickSeveral(ids) {
    const parts = Render.effectiveModules(documentModel, selectedScene).filter(function (part) { return ids.indexOf(part.id) !== -1 && mayJoin(part); }), section = parts.length > 1 ? sectionAt(parts[0].id) : null;
    const all = section && partsOf(section.id).length === parts.length && parts.every(function (part) { return part.section === section.id; });
    several = all || parts.length < 2 ? [] : idsOf(parts);
    selectedModuleId = all ? SECTION_KEY + section.id : parts.length > 1 ? SEVERAL : parts.length ? parts[0].id : null;
    renderCanvas(); renderEasyPanel(true);
  }
  function pickToo(id) {
    const part = effectiveModuleById(id);
    if (!part || !mayJoin(part)) return;
    pickSeveral(oneMore(idsOf(pickedParts().filter(mayJoin)), id, !!sectionNow()));
  }
  // what fills the screen stays behind: it has no place to go to
  function fillsAll(part) { return part.layout.w >= 96 && part.layout.h >= 96; }
  function pickAll() {
    const parts = onPicture(Render.effectiveModules(documentModel, selectedScene)).filter(function (part) { return mayJoin(part) && !fillsAll(part); });
    if (parts.length) pickSeveral(idsOf(parts));
  }
  // as one change goes: with what is hidden of a whole section among them, in the usual look
  function withHidden(parts) {
    if (overrideTargetScene()) return parts;
    const ids = idsOf(parts), whole = function (id) { return !!id && partsOf(id).length > 1 && partsOf(id).every(function (part) { return ids.indexOf(part.id) !== -1; }); };
    const sections = parts.map(function (part) { return part.section; }).filter(whole);
    return parts.concat(Render.effectiveModules(documentModel, selectedScene).filter(function (part) { return part.enabled === false && sections.indexOf(part.section) !== -1; }));
  }

  /* the frame that is drawn round them */

  function pickFrame(event) {
    const area = ($('#studioCanvas .cm-room') || $('#studioCanvas')).getBoundingClientRect();
    const at = function (x, y) { return { x: Math.min(100, Math.max(0, (x - area.left) / area.width * 100)), y: Math.min(100, Math.max(0, (y - area.top) / area.height * 100)) }; };
    const a = at(pointerState.startX, pointerState.startY), b = at(event.clientX, event.clientY);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  }
  // more than half of it is in the frame: so the words on a band are picked without the band
  function inFrame(box) {
    const half = function (part) {
      const at = part.layout, wide = Math.min(at.x + at.w, box.x + box.w) - Math.max(at.x, box.x), high = Math.min(at.y + at.h, box.y + box.h) - Math.max(at.y, box.y);
      return wide > 0 && high > 0 && wide * high > at.w * at.h / 2;
    };
    const ids = idsOf(onPicture(Render.effectiveModules(documentModel, selectedScene)).filter(function (part) { return mayJoin(part) && !fillsAll(part) && half(part); }));
    const all = pointerState.add.concat(ids.filter(function (id) { return pointerState.add.indexOf(id) === -1; }));
    return insideOne(all) ? all : withTheirs(all);
  }
  function drawFrame(event) {
    const room = $('#studioCanvas .cm-room') || $('#studioCanvas'), box = pickFrame(event), ids = inFrame(box);
    $$('#studioCanvas .cm-pick, #studioCanvas .cm-mark').forEach(function (one) { one.remove(); });
    const add = function (name, at) {
      const line = document.createElement('i');
      line.className = name;
      Object.assign(line.style, { left: at.x + '%', top: at.y + '%', width: at.w + '%', height: at.h + '%' });
      room.appendChild(line);
    };
    ids.forEach(function (id) { add('cm-mark is-chosen', effectiveModuleById(id).layout); });
    add('cm-pick', box);
  }

  /* lined up with each other, equal gaps, one size, one colour */

  // what is moved as one: a part, or all of a section
  function unitsOf(parts) {
    const inside = insideOne(idsOf(parts)), out = [];
    parts.forEach(function (part) {
      const section = inside ? null : sectionAt(part.id), there = section && out.find(function (unit) { return unit.section === section.id; });
      if (there) there.parts.push(part); else out.push({ section: section ? section.id : '', parts: [part] });
    });
    return out.map(function (unit) { return Object.assign(unit, { box: rowOf(unit.parts), inset: Math.max.apply(null, unit.parts.map(insetOf)) }); });
  }
  function groupsOf(parts) { return unitsOf(parts).map(function (unit) { return unit.parts; }); }
  const LINE_UPS = { left: ['x', 'w', 0], middle: ['x', 'w', 0.5], right: ['x', 'w', 1], top: ['y', 'h', 0], centre: ['y', 'h', 0.5], bottom: ['y', 'h', 1] };
  function lineUp(where) {
    const parts = severalNow(), way = LINE_UPS[where], at = way[0], size = way[1], share = way[2], all = rowOf(parts), units = unitsOf(parts);
    // (where every one of them can go: one may touch the edge of the screen and another not)
    const low = Math.max.apply(null, units.map(function (unit) { return unit.inset + unit.box[size] * share; })), high = Math.min.apply(null, units.map(function (unit) { return 100 - unit.inset - unit.box[size] * (1 - share); }));
    const line = Math.min(high, Math.max(low, all[at] + all[size] * share));
    units.forEach(function (unit) {
      const go = line - share * unit.box[size] - unit.box[at];
      commitAll(withHidden(unit.parts), movedBy(unit.parts, at === 'x' ? go : 0, at === 'y' ? go : 0));
      // (its words in it too, where nothing is seen of its place)
      if (at === 'x' && unit.parts.length === 1 && wordsLineUp(unit.parts[0])) commitChoice(moduleById(unit.parts[0].id), 'align', ['left', 'center', 'right'][share * 2], alignUsual(unit.parts[0]));
    });
  }
  // how many pairs of them do not touch
  function lyingApart(parts) {
    return parts.reduce(function (sum, part, index) { return sum + parts.slice(index + 1).filter(function (other) { return !boxesMeet(part.layout, other.layout); }).length; }, 0);
  }
  function alignUsual(part) { return part.type === 'logo' || part.type === 'sign' || isGatePiece(part) || isDeskPiece(part) && part.props.stand !== 'beside' || isGateFact(part) && part.props.shows === 'todo' && part.props.only === 'value' ? 'center' : 'left'; }
  function wordsLineUp(part) {
    const props = part.props, piece = part.type === 'flight-piece';
    if (part.type !== 'text' && part.type !== 'logo' && !(piece && !isArtPiece(part) && !isGatePiece(part) && !isStepPiece(part)) && !(isDeskPiece(part) && !isArtPiece(part))) return false;
    return !Schema.behindOf(part.type, props) && !Schema.frameOf(part.type, props) && [props.surface, props.plate].every(function (ground) { return !ground || ground === 'none'; });
  }
  // (at: 'x' side by side, 'y' one above the other)
  function spaceOut(at) {
    const size = at === 'x' ? 'w' : 'h', parts = severalNow(), all = rowOf(parts), units = unitsOf(parts).sort(function (a, b) { return a.box[at] - b.box[at] || a.box[size] - b.box[size]; });
    const gap = (all[size] - units.reduce(function (sum, unit) { return sum + unit.box[size]; }, 0)) / (units.length - 1);
    if (gap < 0) { toast('There is no room between them. Make them smaller first.'); return; }
    let next = all[at];
    units.forEach(function (unit) {
      const go = next - unit.box[at];
      commitAll(withHidden(unit.parts), movedBy(unit.parts, at === 'x' ? go : 0, at === 'y' ? go : 0));
      next += unit.box[size] + gap;
    });
  }
  // as wide as the widest, as high as the highest; a thin line stays thin
  function sameSize(size) {
    const parts = severalNow().filter(function (part) { return !(isThin(part) && part.layout[size] < 1.5); });
    const most = Math.min.apply(null, [Math.max.apply(null, parts.map(function (part) { return part.layout[size]; }))].concat(parts.map(function (part) { return 100 - insetOf(part) * 2; })));
    const at = size === 'w' ? 'x' : 'y';
    parts.forEach(function (part) {
      const to = Object.assign({}, part.layout);
      to[at] -= (most - to[size]) / 2; to[size] = most;
      commitLayout(moduleById(part.id), clampLayout(tidyBox(to), moduleKeepsSafe(part), part));
    });
  }
  function takesInk(part) {
    if (part.type === 'text' || part.type === 'clock') return true;
    if (isDeskPiece(part)) return !isArtPiece(part);
    if (isGateFact(part) && Schema.pieceOnly(part.props) === 'icon') return part.props.shows !== 'aircraft';
    return part.type === 'flight-piece' && part.props.shows !== 'logo' && !isArtPiece(part) && (part.props.shows !== 'status' || !Schema.saysFact(part.props));
  }
  function takesFill(part) { return part.type === 'box' && !Schema.behindOf(part.type, part.props); }
  function oneColour(parts, key, usual) {
    const first = parts[0].props[key] || usual;
    return parts.every(function (part) { return (part.props[key] || usual) === first && !(key === 'fill' && Schema.wearsTheirs(part.props)); }) ? first : '';
  }
  function colourAll(name, value) {
    severalNow().filter(name === 'many-fill' ? takesFill : takesInk).forEach(function (part) {
      const module = moduleById(part.id);
      commitProp(module, name === 'many-fill' ? 'fill' : 'color', value);
      if (name === 'many-fill') commitChoice(module, 'fillFrom', 'none', 'none');
    });
  }

  // (v24328: one typeface for all of them that have letters)
  function letterAll(font) {
    severalNow().filter(hasLetters).forEach(function (part) { commitChoice(moduleById(part.id), 'font', font || 'airport', 'airport'); });
  }

  /* their panel, the keys and what the buttons do */

  function severalPanel(parts) {
    const look = overrideTargetScene(), units = unitsOf(parts), inks = parts.filter(takesInk), fills = parts.filter(takesFill), worded = parts.filter(hasLetters), face = worded.length ? Schema.fontOf(worded[0].type, worded[0].props) : '', single = units.every(function (unit) { return !unit.section; });
    const button = function (what, label, bad) { return '<button type="button" class="easy-button' + (bad ? ' easy-bad' : '') + '" data-many="' + what + '">' + label + '</button>'; };
    const row = function (items) { return '<div class="easy-row easy-steps' + (items.length > 2 ? ' is-three' : '') + '">' + items.map(function (item) { return button(item[0], item[1]); }).join('') + '</div>'; };
    return '<button type="button" class="easy-link board-up" data-many="up">← All parts</button><h2>' + parts.length + ' things picked</h2>' +
      (look ? '<p class="easy-in-look">What you change here is only in “' + escapeHTML(lookName(look)) + '”.</p>' : '') +
      '<p class="easy-line">Pull one and all of them move. Hold Shift and click to add one.</p>' + partLines(parts, single ? false : true) +
      '<h3>Line them up</h3>' + row([['left', 'Left'], ['middle', 'Middle'], ['right', 'Right']]) + row([['top', 'Top'], ['centre', 'Centre'], ['bottom', 'Bottom']]) +
      (units.length > 2 ? '<h3>Equal gaps</h3>' + row([['gaps-x', 'Side by side'], ['gaps-y', 'One above the other']]) : '') +
      '<h3>Size</h3>' + row([['smaller', 'Smaller'], ['bigger', 'Bigger']]) + (single ? row([['same-w', 'All as wide'], ['same-h', 'All as high']]) : '') +
      (inks.length ? '<h3>Colour of the words</h3>' + swatches('many-ink', oneColour(inks, 'color', '')) : '') +
      (fills.length ? '<h3>Colour of the boxes</h3>' + swatches('many-fill', oneColour(fills, 'fill', '#f9c20b')) : '') +
      (worded.length ? fold('many-letters', 'Letters', '<h3>Typeface</h3>' + typefaces('many-font', worded.every(function (part) { return Schema.fontOf(part.type, part.props) === face; }) ? face : 'several')) : '') +
      // what is in front is the same in every look
      (!look && documentModel.modules.length > parts.length ? '<h3>Where things overlap</h3><div class="easy-row easy-steps">' + ORDERS.map(function (item) { return button(item[0], item[1]); }).join('') + '</div>' : '') +
      '<div class="easy-row">' + (look ? '' : button('together', 'Keep together')) + button('take', 'Copy to another screen') + '</div>' +
      '<div class="easy-row easy-part-foot">' + button('copy', 'Copy') + button('hide', 'Hide') + button('delete', 'Delete', true) + '</div>';
  }
  function copySeveral(parts) {
    const from = inOrder(parts), names = sectionNames(from), copies = roomFor(from.length, Object.keys(names).length) && roomForPictures(from) && besideThem(from);
    if (!copies) return;
    putSeveral(copies, names);
    saveDraft('Copied.');
  }
  // the sections that are whole among them, by their id
  function sectionNames(parts) {
    const ids = idsOf(parts), out = {};
    if (insideOne(ids)) return out;
    parts.forEach(function (part) { const section = sectionAt(part.id); if (section) out[section.id] = section.name; });
    return out;
  }
  // put on the picture as they are, what was kept together in a section of its own
  function putSeveral(parts, names) {
    const fresh = {}, here = (documentModel.sections || []).map(function (section) { return section.name; });
    Object.keys(names).forEach(function (old) {
      if (parts.filter(function (part) { return part.section === old; }).length < 2) return;
      fresh[old] = freeSection();
      // (on another screen it keeps its name)
      nameSection(fresh[old], here.indexOf(names[old]) === -1 && !/^Section \d+$/.test(names[old]) ? names[old] : copyName(names[old]));
    });
    const made = putNew(parts, function (part) { return fresh[part.section] || ''; });
    Schema.tidySections(documentModel);
    pickSeveral(idsOf(made));
  }
  function severalKeys(event) { allKeys(event, severalNow(), function () { copySeveral(severalNow()); }, function () { removeAll(groupsOf(severalNow())); }); }
  function many(what) {
    const parts = severalNow();
    if (!parts) return;
    if (what === 'up') { selectedModuleId = null; renderCanvas(); renderEasyPanel(); return; }
    if (what === 'copy') { copySeveral(parts); return; }
    if (what === 'take') { takeAlong(parts); return; }
    if (what === 'hide') { hideAll(groupsOf(parts)); return; }
    if (what === 'delete') { removeAll(groupsOf(parts)); return; }
    if (what === 'together') {
      if ((documentModel.sections || []).length >= Schema.SECTIONS_MOST) { toast('This screen has ' + Schema.SECTIONS_MOST + ' sections. Let one go first.'); return; }
      selectedModuleId = SECTION_KEY + keepTogether(idsOf(parts), '');
      renderCanvas(); renderEasyPanel(true); saveDraft('Kept together.');
      return;
    }
    if (what === 'smaller' || what === 'bigger') growAll(parts, what === 'bigger');
    else if (isOrder(what)) putOver(withHidden(parts), what);
    else {
      const apart = lyingApart(parts);
      if (LINE_UPS[what]) lineUp(what); else if (what === 'same-w' || what === 'same-h') sameSize(what.slice(5)); else spaceOut(what.slice(5));
      renderCanvas(); renderEasyPanel(true);
      saveDraft(lyingApart(severalNow()) < apart ? 'Some lie on each other now. Undo takes it back.' : '');
    }
    // drawn anew, the button that was pressed keeps the cursor
    const again = $('#easyPanel [data-many="' + what + '"]');
    if (again) again.focus();
  }

  /* copied here, pasted on another screen: kept in this browser, so that the
     Studio in another tab has it too */

  const COPIED_KEY = 'orion_studio_copied:v1';
  let copiedHere = null;
  function takeAlong(parts) {
    const canvas = documentModel.canvas, from = inOrder(parts);
    if (!from.length) return;
    if (pastedPicture({ modules: from })) { toast('One picture in it cannot be copied. Pick that picture again.'); return; }
    copiedHere = { at: Date.now(), from: documentModel.id, family: documentModel.family, canvas: { width: canvas.width, height: canvas.height }, names: sectionNames(from), modules: JSON.parse(JSON.stringify(from)) };
    copiedHere.marked = markCopied();
    try { localStorage.setItem(COPIED_KEY, JSON.stringify(copiedHere)); } catch (error) {}
    toast('Copied. Open the other screen and paste it there.');
    return true;
  }
  // and taken off here: one step back
  function cutPicked() {
    const one = selectedModule(), look = overrideTargetScene();
    if (!takeAlong(pickedParts())) return;
    doHere('delete');
    if (!look) toast('Cut. Paste it here or on another screen.');
  }
  // What the computer itself has copied is a word of ours from now on, so that
  // the keys for Paste know what was copied last: these things, or a picture or
  // words from somewhere else.
  const COPIED_WORDS = 'Things of a screen of the Studio';
  let marking = false;
  function markCopied() {
    marking = true;
    try { return document.execCommand('copy') && !marking; } catch (error) { return false; } finally { marking = false; }
  }
  function onCopied(event) {
    if (!marking || !event.clipboardData) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', COPIED_WORDS);
    marking = false;
  }
  function onPasted(event) {
    if (isField(event.target) && event.clipboardData && event.clipboardData.getData('text/plain') === COPIED_WORDS) { event.preventDefault(); toast('Those are things of a screen. Click the picture first, then paste.'); return; }
    if (!mayDrop() || rowNow() || pointerState.mode || isField(event.target) || !event.clipboardData) return;
    event.preventDefault();
    const words = event.clipboardData.getData('text/plain'), pictures = Array.from(event.clipboardData.files || []).filter(function (file) { return /^image\//.test(file.type); }), kept = copiedNow();
    if (pictures.length && words !== COPIED_WORDS) { sendToScreen(pictures, { kind: '', module: null, at: null }); return; }
    if (words && words !== COPIED_WORDS && !(kept && kept.marked === false)) { toast('Add “Words” first, then paste your words there.'); return; }
    pasteHere(null);
  }
  // what was copied last, here or in another tab
  function copiedNow() {
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(COPIED_KEY)); } catch (error) {}
    if (!kept || !Array.isArray(kept.modules) || !kept.modules.length || !kept.canvas || !(kept.canvas.width > 0 && kept.canvas.height > 0)) kept = null;
    return copiedHere && (!kept || !(kept.at >= copiedHere.at)) ? copiedHere : kept;
  }
  // (spot: where it was asked for, with the right button)
  function pasteHere(spot) {
    const kept = copiedNow();
    if (!kept) { toast('Nothing is copied yet.'); return; }
    const here = keptHere(kept), names = {};
    if (!here.parts.length) { toast('None of it can stand on this screen.'); return; }
    // (as they are read on the picture now, or a free place is looked for with others)
    const its = renderContext({});
    here.parts = Schema.readRound(here.parts, its.direction === 'rtl' ? 'rtl' : 'ltr', documentModel.family, Render.bothWay(its));
    Object.keys(kept.names || {}).forEach(function (id) { if (here.parts.filter(function (part) { return part.section === id; }).length > 1) names[id] = String(kept.names[id] || ''); });
    if (!roomFor(here.parts.length, Object.keys(names).length) || !roomForPictures(here.parts)) return;
    // (a header comes to the place of one, where the screen has none: that is free)
    const head = makesRoom() && !onPicture(placed()).some(function (part) { return part.type === 'airline-brand'; }) && here.parts.find(function (part) { return part.type === 'airline-brand'; }), top = head && Schema.checkinSpot(arrangeNow(), head.type);
    const parts = top && !onPicture(placed()).some(function (part) { return boxesMeet(part.layout, top); }) ? here.parts.map(function (part) { return Object.assign(afterChange(part, { by: Math.min(top.w / head.layout.w, top.h / head.layout.h), x: 0, y: 0, dx: 0, dy: 0 }), { layout: onto(part.layout, head.layout, top) }); })
      : makesRoom() && roomGivers(placed()).length ? roomMade(here.parts) : whereItStood(here, spot);
    if (!parts) return;
    putSeveral(parts, names);
    saveDraft(here.left.length ? 'Not for this kind of screen, so left out: ' + here.left.join(', ') + '.' : here.over ? 'Pasted, right over the same things. Pull it to where you want it.' : 'Pasted.');
  }
  // In the place it had, made smaller when this screen has no room for it
  // there; a little lower each time, where the very same stands already.
  function whereItStood(here, spot) {
    // (what may touch the edge of a screen like this one keeps that; the rest stays a little inside)
    const was = rowOf(here.parts), inside = here.same && !here.parts.some(moduleKeepsSafe) ? 0 : SAFE_INSET, edge = here.same && !spot ? 0 : inside, most = 100 - edge * 2, by = Math.min(1, most / was.w, most / was.h), w = was.w * by, h = was.h * by;
    const fit = function (at, size) { return Math.min(100 - edge - size, Math.max(edge, at)); };
    const there = placed(), taken = function (box) {
      return fittedIn(here.parts, box).every(function (part) { return there.some(function (other) { return other.type === part.type && Math.abs(other.layout.x - part.layout.x) + Math.abs(other.layout.y - part.layout.y) < 0.1; }); });
    };
    let box = { x: fit(spot ? spot.x - w / 2 : was.x, w), y: fit(spot ? spot.y - h / 2 : was.y, h), w: w, h: h };
    // (what is as wide as the screen only goes down, and never a step back)
    const on = function (at, size) { return Math.max(at, Math.min(100 - inside - size, at + 2)); };
    for (let times = 0; times < 20 && taken(box); times += 1) box = { x: on(box.x, w), y: on(box.y, h), w: w, h: h };
    here.over = taken(box);
    return fittedIn(here.parts, box);
  }

  /* the right button of the mouse: the same choices, where it is pressed */

  // (gone with the screen it was asked on, and when a key does something else)
  function closeHere() { const menu = $('#easyHere .easy-menu'); if (menu) menu.remove(); }

  function choicesHere() {
    const parts = pickedParts(), one = selectedModule(), out = [];
    if (parts.length) out.push(['copy', 'Copy'], ['take', 'Copy to another screen']);
    if (copiedNow()) out.push(['paste', 'Paste here']);
    if (!parts.length) { out.push(['all', 'Pick everything']); return out; }
    if (!overrideTargetScene() && documentModel.modules.length > parts.length) ORDERS.forEach(function (item) { out.push(item); });
    if (severalNow() && !overrideTargetScene()) out.push(['together', 'Keep together']);
    out.push(['hide', 'Hide']);
    if (!one || !overrideTargetScene() || one.enabled === false) out.push(['delete', 'Delete']);
    return out;
  }
  function doHere(what, spot) {
    const one = selectedModule();
    if (what === 'paste') pasteHere(spot);
    else if (what === 'all') pickAll();
    else if (what === 'take') takeAlong(pickedParts());
    else if (severalNow()) many(what);
    else if (sectionNow()) together(what);
    else if (!one) return;
    else if (what === 'copy') duplicateModule(one);
    else if (what === 'hide') hideModule(one);
    else if (what === 'delete') removeModule(one);
    else if (isOrder(what)) putOver([one], what);
  }
  function hideModule(module) {
    closeUp(module); commitEnabled(module, false); selectedModuleId = null;
    renderCanvas(); renderEasyPanel(true); saveDraft('Hidden. Show it again under “Not on the picture”.');
  }
  function onCanvasMenu(event) {
    if (view !== 'simple' || onBoard() || rowNow()) return;
    event.preventDefault();
    // (a finger that rests while it pulls asks for it too)
    if (choosing || pointerState.mode && pointerState.moved) return;
    pointerState.mode = null;
    const element = event.target.closest('.canvas-module, .cm-frame'), id = element ? element.dataset.moduleId || '' : '', area = ($('#studioCanvas .cm-room') || $('#studioCanvas')).getBoundingClientRect();
    const spot = { x: (event.clientX - area.left) / area.width * 100, y: (event.clientY - area.top) / area.height * 100 };
    if (!element) { if (selectedModuleId) { selectedModuleId = null; renderCanvas(); renderEasyPanel(); } }
    else if (id && idsOf(pickedParts()).indexOf(id) === -1) { const first = selectedModule(), section = sectionAt(id); selectModule(section && !(first && first.section === section.id) ? SECTION_KEY + section.id : id); }
    openHere(event.clientX, event.clientY, spot);
  }
  function openHere(x, y, spot) {
    closeMenu();
    let place = $('#easyHere');
    if (!place) { place = document.createElement('div'); place.id = 'easyHere'; place.className = 'easy-menu-at easy-here'; document.body.appendChild(place); }
    const menu = document.createElement('div');
    menu.className = 'easy-menu';
    menu.innerHTML = choicesHere().map(function (item) { return '<button type="button" data-here="' + item[0] + '"' + (item[0] === 'delete' ? ' class="easy-bad"' : '') + '>' + item[1] + '</button>'; }).join('');
    place.appendChild(menu);
    // (all of it in the window)
    place.style.left = Math.max(6, Math.min(x, window.innerWidth - menu.offsetWidth - 6)) + 'px';
    place.style.top = Math.max(6, Math.min(y, window.innerHeight - menu.offsetHeight - 6)) + 'px';
    const buttons = $$('button', menu);
    buttons.forEach(function (button, index) {
      button.addEventListener('click', function () { closeMenu(); doHere(button.dataset.here, spot); });
      button.addEventListener('keydown', function (event) {
        const way = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (way) { event.preventDefault(); event.stopPropagation(); buttons[(index + way + buttons.length) % buttons.length].focus(); }
      });
    });
    buttons[0].focus({ preventScroll: true });
  }

  /* its panel, and the panel while things are chosen */

  function choosingPanel() {
    const parts = choosing.ids.map(effectiveModuleById).filter(Boolean);
    return (choosing.pick ? '<h2>Pick several</h2><p class="easy-lead">Click the things on the picture. Click one again to leave it out.</p>'
      : '<h2>Keep together</h2><p class="easy-lead">Click the things on the picture that go together. Click one again to leave it out.</p>') +
      '<h3>Chosen so far</h3>' + (parts.length ? '<ul class="easy-chosen">' + parts.map(function (part) { return '<li>' + escapeHTML(partName(part)) + '</li>'; }).join('') + '</ul>' : '<p class="easy-line">Nothing yet.</p>');
  }
  function sectionPanel(section) {
    const look = overrideTargetScene(), parts = partsOf(section.id), iata = escapeHTML(documentModel.airport.iata);
    const button = function (what, label, bad) { return '<button type="button" class="easy-button' + (bad ? ' easy-bad' : '') + '" data-together="' + what + '">' + label + '</button>'; };
    const more = documentModel.modules.some(function (part) { return part.section !== section.id; });
    return '<button type="button" class="easy-link board-up" data-together="up">← All parts</button><h2>' + escapeHTML(section.name) + '</h2>' +
      (look ? '<p class="easy-in-look">Where it stands and how big it is, you change only in “' + escapeHTML(lookName(look)) + '”. What is kept together is the same in every look.</p>' : '') +
      '<p class="easy-line">They move together. Pick one to change it alone.</p>' + partLines(parts) +
      '<h3>Size</h3><div class="easy-row">' + button('smaller', 'Smaller') + button('bigger', 'Bigger') + '</div>' +
      // what is in front is the same in every look
      (!look && more ? '<h3>Where things overlap</h3><div class="easy-row easy-steps">' + ORDERS.map(function (item) { return button(item[0], item[1]); }).join('') + '</div>' : '') +
      '<h3>What is in it</h3><div class="easy-row">' + button('change', 'Add or leave out') + button('apart', 'Stop keeping together') + '</div>' +
      '<h3>Other screens</h3>' + (cloud.canChange ? '<div class="easy-row">' + button('keep', 'Keep this section for other screens') + button('take', 'Copy to another screen') + '</div>'
        : '<p class="easy-line">' + (cloud.signedIn ? 'Only an Admin or a Manager of ' + iata + ' can keep it for other screens.' : 'Sign in to keep it for other screens.') + '</p>') +
      '<div class="easy-row easy-part-foot">' + button('copy', 'Copy') + button('hide', 'Hide') + button('delete', 'Delete', true) + '</div>';
  }
  // on the panel of one part: the way into a section, or back to the whole of it
  function togetherLine(module) {
    const section = sectionAt(module.id);
    if (section) return '<p class="easy-line easy-together">In “' + escapeHTML(section.name) + '”. <button type="button" class="easy-link" data-together="whole">Back to the whole section</button> <button type="button" class="easy-link" data-together="more">Pick more</button></p>';
    const others = Render.effectiveModules(documentModel, selectedScene).filter(mayJoin);
    return others.length > 1 && others.some(function (part) { return part.id === module.id; }) ? '<p class="easy-line easy-together"><button type="button" class="easy-link" data-together="start">Keep together with others</button> <button type="button" class="easy-link" data-together="more">Pick more</button></p>' : '';
  }
  function together(what, module) {
    const section = module ? sectionAt(module.id) : sectionNow();
    if (what === 'start') { chooseWith(module); return; }
    if (what === 'more') { choosing = { ids: [module.id], into: '', from: module.id, pick: true }; selectedModuleId = null; renderCanvas(); renderEasyPanel(true); return; }
    if (what === 'up') { selectedModuleId = null; renderCanvas(); renderEasyPanel(); return; }
    if (!section) return;
    if (what === 'whole') { selectedModuleId = SECTION_KEY + section.id; renderCanvas(); renderEasyPanel(); }
    else if (what === 'change') chooseWith(partsOf(section.id)[0]);
    else if (what === 'smaller' || what === 'bigger') growSection(section, what === 'bigger');
    // (with what is hidden of it: shown again, or in another look, it lies where it lay)
    else if (isOrder(what)) putOver(partsOf(section.id, true), what);
    else if (what === 'apart') takeApart(section);
    else if (what === 'keep') keepSection(section);
    else if (what === 'copy') copySection(section);
    else if (what === 'take') takeAlong(partsOf(section.id));
    else if (what === 'hide') hideSection(section);
    else if (what === 'delete') removeSection(section);
    // drawn anew, the button that was pressed keeps the cursor
    const again = (['smaller', 'bigger'].indexOf(what) !== -1 || isOrder(what)) && $('#easyPanel [data-together="' + what + '"]');
    if (again) again.focus();
  }

  /* ── Canvas interaction ────────────────────────────────────────────── */

  // (parts: those of the section that is moved; inside: the one of them the
  // press was on, picked alone when nothing moved)
  function onMac() { return typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform || ''); }
  const pointerState = { mode: null, moduleId: null, handle: '', startX: 0, startY: 0, origin: null, moved: false, parts: null, inside: '', over: '', whole: false, add: [] };
  const doublePress = { id: null, time: 0, x: 0, y: 0 };
  // v24324 - what was picked in the list can lie under another: pulled on the
  // picture it is what moves, and a press alone picks what is on top. Only while
  // it stays picked (renderEasyPanel), and has room to move.
  let listed = '';
  function pulledFromUnder(top, spot) {
    if (!listed || listed === top || !spot) return '';
    const whole = sectionNow(), its = whole ? inOrder(partsOf(whole.id)).reverse() : [effectiveModuleById(listed)], room = whole ? rowOf(its) : its[0] && its[0].layout;
    if (its.some(function (part) { return part && part.id === top; }) || !room || room.w >= 96 && room.h >= 96) return '';
    const held = its.find(function (part) { return part.enabled !== false && holdsSpot(part.layout, spot); });
    return held ? held.id : '';
  }
  // where the last press on a part was, in % of the picture
  let pressedAt = null;
  function spotIn(element, event) {
    const module = element.dataset.moduleId && effectiveModuleById(element.dataset.moduleId), box = module && element.getBoundingClientRect();
    return box && box.width && box.height ? { x: module.layout.x + (event.clientX - box.left) / box.width * module.layout.w, y: module.layout.y + (event.clientY - box.top) / box.height * module.layout.h } : null;
  }
  function holdsSpot(layout, spot) { return spot.x >= layout.x && spot.x <= layout.x + layout.w && spot.y >= layout.y && spot.y <= layout.y + layout.h; }

  // the step while a part is dragged or stretched, in % of the screen
  const SNAP = 0.5;
  function snap(value) { return Math.round(value / SNAP) * SNAP; }

  // v24238 — ALIGNMENT GUIDES while a module is dragged: its left, centre or
  // right (top, middle or bottom) within GUIDE_PULL of the canvas centre or
  // edge, or of another module's edge or centre, goes there, and a line
  // shows where. Only on the canvas being edited; nothing is saved of them.
  // (movingId: one id, or those of a section, which is one box to the others)
  const GUIDE_PULL = 0.6;
  function guideLines(axis, movingId) {
    const lines = [0, 50, 100];
    Render.effectiveModules(documentModel, selectedScene).forEach(function (other) {
      if ([].concat(movingId).indexOf(other.id) !== -1 || other.enabled === false || !other.layout) return;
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
    const canvas = $('#studioCanvas .cm-room') || $('#studioCanvas');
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

  // v24325 - pulled by a handle, only that side goes: to the edge at most (inset:
  // how far from that of the screen), and the one across stays where it is
  function insideOf() { return documentModel.canvas.safeArea ? SAFE_INSET : 0; }
  function oneSide(hand, origin, handle, module, inset) {
    const out = Object.assign({}, hand), least = Schema.leastSide(module && module.type);
    [['x', 'w', 'w', 'e'], ['y', 'h', 'n', 's']].forEach(function (way) {
      const at = way[0], size = way[1], far = origin[at] + origin[size];
      if (handle.indexOf(way[2]) !== -1) { out[at] = Math.min(far - least, Math.max(Math.min(inset, origin[at]), hand[at])); out[size] = far - out[at]; }
      if (handle.indexOf(way[3]) !== -1) out[size] = Math.max(least, Math.min(Math.max(100 - inset, far), origin[at] + hand[size]) - origin[at]);
    });
    if (module && module.props.lockAspect && origin.h > 0) {
      const ratio = origin.w / origin.h;
      if (handle === 'n' || handle === 's') out.w = out.h * ratio; else out.h = out.w / ratio;
      if (handle.indexOf('n') !== -1) out.y = origin.y + origin.h - out.h;
    }
    return out;
  }

  function applyPointerLayout(layout) {
    // the part, and the frame above the picture that shows it is picked
    $$('#studioCanvas .canvas-module[data-module-id="' + pointerState.moduleId + '"], #studioCanvas .cm-frame').forEach(function (element) {
      element.style.left = layout.x + '%';
      element.style.top = layout.y + '%';
      element.style.width = layout.w + '%';
      element.style.height = layout.h + '%';
    });
    showPlace(layout);
  }

  function pointerLayout(event) {
    // (beside a message that always shows, the parts have the room above it)
    const rect = ($('#studioCanvas .cm-room') || $('#studioCanvas')).getBoundingClientRect();
    const deltaX = (event.clientX - pointerState.startX) / rect.width * 100;
    const deltaY = (event.clientY - pointerState.startY) / rect.height * 100;
    const origin = pointerState.origin;
    const module = moduleById(pointerState.moduleId);
    let layout = Object.assign({}, origin);
    let hand = null;
    pointerState.guides = null;
    if (pointerState.mode === 'drag') {
      hand = Object.assign({}, origin, { x: origin.x + deltaX, y: origin.y + deltaY });
      layout.x = snap(origin.x + deltaX);
      layout.y = snap(origin.y + deltaY);
      const guideX = pullToGuide(layout.x, layout.w, 'x', pointerState.moduleId);
      const guideY = pullToGuide(layout.y, layout.h, 'y', pointerState.moduleId);
      if (guideX) layout.x = guideX.start;
      if (guideY) layout.y = guideY.start;
      pointerState.guides = { x: guideX ? guideX.line : null, y: guideY ? guideY.line : null };
    } else {
      const handle = pointerState.handle;
      if (handle.indexOf('e') !== -1) layout.w = snap(origin.w + deltaX);
      if (handle.indexOf('s') !== -1) layout.h = snap(origin.h + deltaY);
      if (handle.indexOf('w') !== -1) { layout.x = snap(origin.x + deltaX); layout.w = snap(origin.w - deltaX); }
      if (handle.indexOf('n') !== -1) { layout.y = snap(origin.y + deltaY); layout.h = snap(origin.h - deltaY); }
      hand = Object.assign({}, layout);
      layout = oneSide(hand, origin, handle, module, module && !moduleKeepsSafe(module) ? 0 : insideOf());
    }
    const safe = clampLayout(layout, module ? moduleKeepsSafe(module) : true, module);
    // v24325 - it stops a little before the edge of the screen. Pulled on past
    // that edge it goes to it, on that side alone, and may stay there
    const past = function (at, size) { return hand[at] < -PULLED_ON || hand[at] + hand[size] > 100 + PULLED_ON; };
    const over = { x: past('x', 'w'), y: past('y', 'h') };
    pointerState.toEdge = !!module && moduleKeepsSafe(module) && documentModel.canvas.safeArea && !makesRoom() && (over.x || over.y);
    if (!pointerState.toEdge) return safe;
    const free = clampLayout(pointerState.mode === 'drag' ? hand : oneSide(hand, origin, pointerState.handle, module, 0), false, module), guides = pointerState.guides;
    if (guides) { if (over.x) guides.x = null; if (over.y) guides.y = null; }
    return { x: (over.x ? free : safe).x, y: (over.y ? free : safe).y, w: (over.x ? free : safe).w, h: (over.y ? free : safe).h };
  }

  // a press on the picture takes the cursor out of a field above it (the name of
  // the screen), and words of the page that are marked are so no longer: the
  // keys are for the picture from then on
  // (a field of the panel is left by itself, when the part that is pressed gets
  // a panel of its own)
  function handsFree(pressed) {
    const field = document.activeElement, marked = window.getSelection();
    if (isField(field) && !(pressed && field.closest('#easyPanel'))) field.blur();
    if (marked && marked.removeAllRanges && !isField(document.activeElement)) marked.removeAllRanges();
  }
  function onCanvasPointerDown(event) {
    // (on a Mac the key Control and a press is the right button)
    if (event.button !== 0 || onMac() && event.ctrlKey) return;
    const handle = event.target.closest('.cm-handle'), more = event.shiftKey || (onMac() ? event.metaKey : event.ctrlKey);
    let moduleElement = event.target.closest('.canvas-module, .cm-frame');
    if (choosing) {
      event.preventDefault();
      if (moduleElement && moduleElement.dataset.moduleId) chooseToo(moduleElement.dataset.moduleId);
      return;
    }
    if (rowDown(event)) return;
    handsFree(moduleElement);
    // (with Shift, what fills the screen is no more than the ground of the frame)
    if (more && !handle && moduleElement && moduleElement.dataset.moduleId && fillsAll(effectiveModuleById(moduleElement.dataset.moduleId))) moduleElement = null;
    if (!moduleElement) {
      // from here a frame can be drawn round things
      const had = more ? idsOf(pickedParts().filter(mayJoin)) : [];
      if (selectedModuleId && !more) { selectedModuleId = null; renderCanvas(); renderEasyPanel(); }
      Object.assign(pointerState, { mode: 'pending', moduleId: null, handle: '', startX: event.clientX, startY: event.clientY, origin: null, moved: false, parts: null, inside: '', over: '', whole: true, add: had });
      $('#studioCanvas').setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    const top = moduleElement.dataset.moduleId || moduleElement.dataset.frame, spot = handle ? null : spotIn(moduleElement, event);
    if (spot) pressedAt = spot;
    const id = !more && pulledFromUnder(top, spot) || top;
    // v24326 - Shift and a second thing: both are picked, and more can come
    const first = selectedModule(), whole = sectionNow(), group = severalNow();
    if (more && !handle && moduleById(id) && selectedModuleId) {
      event.preventDefault();
      pickToo(id);
      return;
    }
    const now = Date.now();
    const isDouble = doublePress.id === top && now - doublePress.time < 450 &&
      Math.abs(event.clientX - doublePress.x) < 8 && Math.abs(event.clientY - doublePress.y) < 8;
    doublePress.id = top; doublePress.time = now; doublePress.x = event.clientX; doublePress.y = event.clientY;
    const moduleForDouble = moduleById(top);
    if (isDouble && moduleForDouble) {
      doublePress.time = 0;
      // after the browser is done with this press: it takes the cursor out of
      // the field the double click has just put it in
      setTimeout(function () { moduleDoubleClick(moduleForDouble); }, 0);
      return;
    }
    // one of a section: the whole of it, unless one of its things is picked alone
    const many = group && (id === SEVERAL || several.indexOf(id) !== -1) ? group : null;
    const section = many ? null : id === selectedModuleId ? whole : sectionAt(id);
    const together = section && !(first && first.section === section.id) ? section : null;
    const key = many ? SEVERAL : together ? SECTION_KEY + together.id : id, again = key === selectedModuleId;
    if (!again) selectModule(key);
    const module = moduleById(id);
    if (!module && !together && !many) return;
    pointerState.parts = many || (together ? partsOf(together.id) : null);
    // v24328 - words pulled by a corner: they and their box grow together (by a
    // side it is the box alone)
    const words = handle && handle.dataset.handle.length === 2 && !pointerState.parts && effectiveModuleById(id);
    pointerState.single = !!words && lettersOf(words) > 0 && !fillsItsBox(words);
    if (pointerState.single) pointerState.parts = [words];
    pointerState.inside = pointerState.parts && again && module && !handle && id === top ? id : '';
    pointerState.over = id === top ? '' : top;
    const effective = pointerState.parts ? { layout: rowOf(pointerState.parts) } : effectiveModuleById(id) || module;
    // (what fills the screen cannot be moved: pulled on it, the frame is drawn)
    pointerState.whole = !handle && !pointerState.parts && fillsAll(effective); pointerState.add = [];
    pointerState.mode = handle ? 'resize' : 'pending';
    pointerState.handle = handle ? handle.dataset.handle : '';
    pointerState.moduleId = key;
    pointerState.startX = event.clientX;
    pointerState.startY = event.clientY;
    pointerState.origin = Object.assign({}, effective.layout);
    pointerState.moved = false;
    $('#studioCanvas').setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function onCanvasPointerMove(event) {
    if (rowPress) { rowMove(event); return; }
    if (!pointerState.mode) return;
    if (pointerState.mode === 'pending') {
      if (Math.abs(event.clientX - pointerState.startX) + Math.abs(event.clientY - pointerState.startY) < 4) return;
      pointerState.mode = pointerState.whole ? 'pick' : 'drag';
    }
    pointerState.moved = true;
    if (pointerState.mode === 'pick') { drawFrame(event); return; }
    if (pointerState.parts) drawSection(sectionPointer(event)); else applyPointerLayout(pointerLayout(event));
    showGuides(pointerState.guides);
  }

  function onCanvasPointerUp(event) {
    if (rowPress) { rowUp(event); return; }
    if (!pointerState.mode) return;
    // (one that the system took back tells no place: nothing is moved)
    const back = event.type === 'pointercancel', module = back ? null : moduleById(pointerState.moduleId), single = pointerState.single, parts = !back && pointerState.parts && (single ? pointerState.parts : severalNow() || sectionNow() && pickedParts());
    if (back) pointerState.over = '';
    if (pointerState.mode === 'pick' || !pointerState.moduleId) {
      const ids = !back && pointerState.mode === 'pick' ? inFrame(pickFrame(event)) : [];
      pointerState.mode = null;
      if (ids.length) pickSeveral(ids); else renderCanvas();
      return;
    }
    if (parts && pointerState.moved) {
      commitAll(single ? parts : withHidden(parts), sectionPointer(event));
      saveDraft();
    } else if (parts && pointerState.inside) {
      // (of several: that one alone, or the section it came with)
      const its = severalNow() && !insideOne(several) ? sectionAt(pointerState.inside) : null;
      selectedModuleId = its ? SECTION_KEY + its.id : pointerState.inside;
    }
    else if (pointerState.over && !pointerState.moved) { const its = module && module.section === (moduleById(pointerState.over) || {}).section ? null : sectionAt(pointerState.over); selectedModuleId = its ? SECTION_KEY + its.id : pointerState.over; }
    if (module && pointerState.moved && !single) {
      commitLayout(module, pointerLayout(event));
      // (of the part itself, in every look, as its switch in "Exact place and size")
      if (pointerState.toEdge) module.props.keepSafe = false;
      saveDraft(pointerState.toEdge ? 'It is at the edge now. Some TVs cut a little off there.' : '');
    }
    pointerState.mode = null;
    pointerState.moduleId = null;
    pointerState.parts = null;
    pointerState.single = false;
    renderCanvas();
    renderEasyPanel();
  }

  function onKeyDown(event) {
    if (view === 'start' || anyWindowOpen() || isField(event.target)) return;
    // (a slider and a switch keep their own keys, and those with Cmd or Ctrl work as anywhere)
    if ((event.target.tagName || '').toLowerCase() === 'input' && !event.metaKey && !event.ctrlKey) return;
    if (['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'Enter', ' ', 'Escape'].indexOf(event.key) === -1) closeHere();
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
      return;
    }
    if (onBoard()) { boardEditor.key(event); return; }
    if (rowNow()) { rowKeys(event); return; }
    if (choosing || pointerState.mode) return;
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
      const letter = event.key.toLowerCase();
      if (letter === 'a') { event.preventDefault(); pickAll(); return; }
      // (words of the page that are marked are copied as anywhere)
      if (letter === 'c') { if (!String(window.getSelection())) takeAlong(pickedParts()); return; }
      if (letter === 'x') { if (!String(window.getSelection())) cutPicked(); return; }
    }
    if (severalNow()) { severalKeys(event); return; }
    if (sectionNow()) { sectionKeys(event, sectionNow()); return; }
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
    const effective = effectiveModuleById(module.id) || module;
    const was = JSON.stringify(effective.layout);
    commitLayout(module, clampLayout({
      x: effective.layout.x + moves[event.key][0],
      y: effective.layout.y + moves[event.key][1],
      w: effective.layout.w,
      h: effective.layout.h
    }, moduleKeepsSafe(module), module));
    if (JSON.stringify((effectiveModuleById(module.id) || module).layout) === was) { toast('It is at the edge of the screen already.'); return; }
    renderCanvas(); renderEasyPanel();
    saveDraft();
  }

  /* ── THE ROW OF A LIST (v24314) ────────────────────────────────────────
     One row of a flight list is laid out by hand, on the picture itself: the
     things of the first flight are moved and stretched in its row, and every
     other flight follows. It is kept with the list (props.row, studio-schema.js
     rowOf), in the look on the picture as any other change of a part. What
     tells of a new time or a cancelled flight is moved, never taken off. */

  // the list whose row is laid out, and the thing in it that is picked
  let rowOpen = null;
  let rowPress = null;
  const ROW_NAMES = { logo: 'Airline logo', airline: 'Airline', city: 'City', code: 'Airport code', flight: 'Flight number', weather: 'Weather there', gate: 'Gate', time: 'Time', revised: 'New time', status: 'Status' };
  const READY_ROWS = { line: 'One line', two: 'Two lines', time: 'Time first', signs: 'Signs' };
  // how wide and high a thing is that comes into the row, the first that finds room
  const ROW_ROOM = { logo: [6, 64], airline: [20, 32], gate: [8, 56], time: [13, 48], code: [7, 48], weather: [10, 48], revised: [12, 48] };
  function rowSide(module) { return module.props.direction || (documentModel.family === 'bids' ? 'arrivals' : 'departures'); }
  function rowName(fact, module) { return fact === 'gate' && rowSide(module) === 'arrivals' ? 'Belt' : ROW_NAMES[fact]; }
  function mayOwnRow(module) { return Schema.rowAlways(module.type).length > 0 && !isLater(module) && (Schema.madeFromEmpty(documentModel) || module.type === 'flight-assignment' || !!Schema.rowOf(module.type, module.props.row)); }
  function rowNow() {
    const module = rowOpen && rowOpen.id === selectedModuleId ? effectiveModuleById(rowOpen.id) : null;
    const laid = module && module.enabled !== false && mayOwnRow(module) ? Schema.rowOf(module.type, module.props.row) : null;
    if (!laid) { rowOpen = null; return null; }
    // (as it is drawn: with more flights than when it was laid out some of it is higher)
    const high = rowHighNow(module, laid), row = Schema.rowSeen(laid, high);
    const part = row.parts.find(function (one) { return one.shows === rowOpen.part; }) || null;
    if (!part) rowOpen.part = '';
    return { module: module, row: row, part: part, high: high };
  }
  // the place of the smallest letters that are read, in hundredths of its row
  function rowHighNow(module, row) {
    const context = Object.assign(renderContext(), { screenParts: onPicture(placed()) }), list = rowLine(module);
    return Render.rowHigh(Render.rowSizes(module, context, row, !!list && !!$('.fx-page', list.closest('.canvas-module'))), context);
  }
  function keepRow(row) { commitProp(moduleById(rowOpen.id), 'row', row); }
  // v24331 - THE TITLES OF A LIST THAT WERE PARTS OF THEIR OWN, where the list says
  // them itself again: those that still stand over it go, with their ground and the
  // number of its page. What staff put there themselves stays, and so does a title
  // that was moved away.
  function madeWith(list, part) {
    const mine = Schema.readsOf(list), its = Schema.readsOf(part);
    return part.id !== list.id && (mine && its ? mine.group === its.group : part.id.indexOf(list.id + '__') === 0);
  }
  function titlesHome(id) {
    const look = overrideTargetScene(), list = effectiveModuleById(id);
    if (!list || !list.props.row || list.props.row.heads !== 'apart') return false;
    const its = placed().filter(function (part) { return part.enabled !== false && madeWith(list, part) && Schema.onTitleLine(list, part); });
    its.forEach(function (part) { if (look) commitEnabled(moduleById(part.id), false); else dropPart(part.id); });
    if (look) return its.length > 0;
    // (in every look: the titles are gone there too)
    documentModel.scenes.forEach(function (scene) { const own = ((scene.overrides || {})[id] || {}).props; if (own && own.row && own.row.heads === 'apart') { own.row = Object.assign({}, own.row); delete own.row.heads; } });
    Schema.tidySections(documentModel);
    return its.length > 0;
  }
  // (and in a look that is as the usual one again they are there again)
  function titlesBack(id) {
    const list = effectiveModuleById(id);
    if (!overrideTargetScene() || !list || !list.props.row || list.props.row.heads !== 'apart') return;
    const its = placed().filter(function (part) { return moduleById(part.id).enabled !== false && madeWith(list, part) && Schema.onTitleLine(list, part); });
    if (its.every(function (part) { return part.enabled === false; })) its.forEach(function (part) { commitEnabled(moduleById(part.id), true); });
  }
  function readyRow(name, module) {
    const columns = module.props.columns || {}, always = Schema.rowAlways(module.type);
    // what the list leaves out stays out of its row
    // (nor does a check-in screen of one airline say its name in every row)
    const out = Schema.ROW_FACTS.filter(function (fact) { return always.indexOf(fact) === -1 && (columns[fact] === false || fact === 'airline' && module.type === 'flight-assignment' && !!airlineNow()); });
    return Templates.readyRow(name, documentModel.canvas.height > documentModel.canvas.width ? 'tall' : 'wide', out);
  }
  // v24327 - the row as the list stands on the picture: its columns where they
  // are, its letters as large as they are. null where that is no row of its own.
  function rowAsShown(module) {
    const line = $('#studioCanvas .canvas-module[data-module-id="' + module.id + '"] .fx-table:not(.is-own) .fx-row:not(.fx-row-blank)'), room = line && line.getBoundingClientRect();
    if (!room || !room.width || !room.height) return null;
    const out = module.props.columns || {}, facts = ['logo', 'airline', 'destination', 'flight', 'gate', 'time', 'status'].filter(function (key) { return out[key] !== false; });
    const two = function (number) { return Math.round(number * 100) / 100; }, letters = parseFloat(getComputedStyle(line).fontSize) * 125 / room.height;
    const high = Render.rowHigh({ line: room.height / $('#studioCanvas').getBoundingClientRect().width * 100 }, renderContext());
    const parts = Array.prototype.map.call(line.children, function (cell, index) {
      const its = cell.getBoundingClientRect(), fact = facts[index] === 'destination' ? 'city' : facts[index], least = Schema.rowLeast(fact, high);
      const w = Math.max(least.w, its.width / room.width * 100), h = Math.min(96, Math.max(least.h, fact === 'logo' ? its.height / room.height * 100 : letters));
      return { shows: fact, x: two((rowMirrored() ? room.right - its.right : its.left - room.left) / room.width * 100), y: two((100 - h) / 2), w: two(w), h: two(h) };
    });
    const row = Object.assign({ parts: parts }, Schema.ROW_TITLES), meets = parts.some(function (part, index) { return parts.some(function (other, at) { return at > index && Schema.rowMeets(part, other); }); });
    // (rows that touch hide what is behind the list)
    if (module.props.big !== true) { row.round = 'none'; if (!Schema.behindOf(module.type, module.props)) row.gap = 'none'; }
    return meets ? null : Schema.rowOf(module.type, row);
  }
  function openRow() {
    const module = effectiveModuleById(selectedModuleId);
    if (!module || !mayOwnRow(module)) return;
    rowOpen = { id: module.id, part: '' };
    // (as many flights as the check-in screen shows now)
    const now = module.type === 'flight-assignment' ? $$('#studioCanvas .canvas-module[data-module-id="' + module.id + '"] .ck-row').length : 0;
    if (now && !module.props.maxRows) commitProp(moduleById(module.id), 'maxRows', Math.min(12, Math.max(3, now)));
    if (!Schema.rowOf(module.type, module.props.row)) { keepRow(rowAsShown(module) || readyRow('line', module)); saveDraft(); }
    renderCanvas(); renderEasyPanel(true);
  }
  function rowMeetsAny(row, part) { return row.parts.some(function (other) { return other.shows !== part.shows && Schema.rowMeets(other, part); }); }
  const ROW_TAKEN = 'Something else stands there. Make room first.';
  // a thing of the row (the picked one) at another place: kept, unless something
  // stands there
  function placeInRow(place, fact) {
    const at = rowNow(), was = at && (fact ? at.row.parts.find(function (part) { return part.shows === fact; }) : at.part);
    if (!was) return false;
    const one = Object.assign({}, was, place);
    if (rowMeetsAny(at.row, one)) { toast(ROW_TAKEN); return false; }
    keepRow(Object.assign({}, at.row, { parts: at.row.parts.map(function (part) { return part.shows === one.shows ? one : part; }) }));
    return true;
  }
  // what is chosen on the panel: of the picked thing, or of the whole row. The
  // usual answer is not written.
  function rowChoice(name, value) {
    const at = rowNow();
    if (!at) return;
    const row = JSON.parse(JSON.stringify(at.row)), on = ['align', 'weight', 'color', 'sign', 'word', 'art', 'column'].indexOf(name) !== -1 ? row.parts.find(function (part) { return part.shows === rowOpen.part; }) : row;
    if (!on) return;
    // (a switch for a colour: a first one, and none)
    if (value === true && ROW_TINTS[name]) value = ROW_TINTS[name];
    if (value === false && ROW_TINTS[name]) value = undefined;
    // one colour for a whole column, whichever of its things it is chosen for
    if (name === 'column') {
      const beside = Schema.rowColumns(row).find(function (column) { return column.shows.indexOf(rowOpen.part) !== -1; }).shows;
      row.parts.forEach(function (part) { if (beside.indexOf(part.shows) !== -1) delete part.column; });
    }
    const usual = { align: 'left', weight: 700, sign: false, word: false, art: false, states: false, heads: true, caps: true, gap: 'usual', round: 'usual' };
    if (value === usual[name]) delete on[name]; else on[name] = value;
    if (name === 'heads') titlesHome(rowOpen.id);
    keepRow(row);
  }
  const ROW_TINTS = { ground2: '#2f8df4', column: '#2f8df4' };
  // the first place with room for it, from the start of the row, smaller where it must
  function roomInRow(row, fact, high) {
    const size = ROW_ROOM[fact];
    for (const share of [1, 0.75, 0.55]) {
      const least = Schema.rowLeast(fact, high), w = Math.max(least.w, size[0] * share), h = Math.max(least.h, size[1] * share);
      for (let y = 0; y <= 1; y += 0.25) for (let x = 1.4; x + w <= 98.7; x += 0.7) {
        const one = { shows: fact, x: Math.round(x * 100) / 100, y: Math.round((8 + y * (84 - h)) * 100) / 100, w: w, h: h };
        if (!rowMeetsAny(row, one)) return one;
      }
    }
    return null;
  }
  function rowDo(what, fact) {
    if (what === 'open') { openRow(); return; }
    const at = rowNow();
    if (!at) return;
    const row = at.row, done = function (said) { renderCanvas(); renderEasyPanel(true); saveDraft(said); };
    if (what === 'close') { rowOpen = null; renderCanvas(); renderEasyPanel(true); return; }
    if (what === 'up') { rowOpen.part = ''; renderCanvas(); renderEasyPanel(true); return; }
    if (what === 'pick') { rowOpen.part = fact; renderCanvas(); renderEasyPanel(true); return; }
    // (in another look it is said, where the usual look has a row of its own)
    if (what === 'usual') { titlesHome(at.module.id); rowOpen = null; commitChoice(moduleById(at.module.id), 'row', 'none', 'none'); done('The usual list again.'); return; }
    // (the colours and the letters of the row are kept)
    if (what === 'plain') { const next = Object.assign({}, row); Schema.ROW_COLOURS.forEach(function (key) { delete next[key]; }); next.parts = row.parts.map(function (part) { const one = Object.assign({}, part); delete one.color; delete one.column; return one; }); keepRow(Object.assign(next, Schema.ROW_TITLES)); done('The usual colours again.'); return; }
    if (what === 'ready') { const ready = readyRow(fact, at.module); Schema.ROW_COLOURS.concat(['caps']).forEach(function (key) { if (key in row) ready[key] = row[key]; }); rowOpen.part = ''; const home = titlesHome(at.module.id); keepRow(ready); done(!home ? undefined : ready.heads === false ? 'The titles went. This row has none.' : 'The list has its own titles again.'); return; }
    if (what === 'add') {
      // (in a row of one line beside the others, in its usual place; else into the
      // first place with room, or the others come closer together)
      const beside = function () { return Templates.rowWith(row, fact, ROW_ROOM[fact], Object.assign({}, Schema, { rowLeast: function (name) { return Schema.rowLeast(name, at.high); } })); };
      const room = function () { const one = roomInRow(row, fact, at.high); return one && Object.assign({}, row, { parts: row.parts.concat([one]) }); };
      const next = Templates.rowIsLine(row) ? beside() || room() : room() || beside();
      if (!next) { toast('No room in the row. Make something smaller first.'); return; }
      keepRow(next);
      rowOpen.part = fact; done(next.parts.some(function (part) { return row.parts.some(function (was) { return was.shows === part.shows && was.w !== part.w; }); }) ? 'The others came closer together.' : undefined); return;
    }
    if (what === 'off' && at.part) {
      if (Schema.rowAlways(at.module.type).indexOf(at.part.shows) !== -1) { toast(rowStays(at)); return; }
      const next = Templates.rowWithout(row, at.part.shows), moved = next.parts.some(function (part) { return !row.parts.some(function (was) { return was.shows === part.shows && was.x === part.x && was.w === part.w; }); });
      // (the colour of its column stays, with what else stands there)
      const mates = at.part.column ? Schema.rowColumns(row).find(function (column) { return column.shows.indexOf(at.part.shows) !== -1; }).shows : [], heir = next.parts.find(function (part) { return mates.indexOf(part.shows) !== -1; });
      if (heir) heir.column = at.part.column;
      keepRow(next);
      rowOpen.part = ''; done(moved ? 'Taken off. The others took its room.' : undefined);
    }
  }
  function rowStays(at) { return rowName(at.part.shows, at.module) + ' always stays: passengers need it. You can move it.'; }

  /* on the picture */

  function inPicture(rect) {
    const whole = $('#studioCanvas').getBoundingClientRect(), share = function (value, of) { return (of ? value / of * 100 : 0).toFixed(3) + '%'; };
    return 'left:' + share(rect.left - whole.left, whole.width) + ';top:' + share(rect.top - whole.top, whole.height) + ';width:' + share(rect.width, whole.width) + ';height:' + share(rect.height, whole.height);
  }
  function rowMirrored() { return $('#studioCanvas').dataset.direction === 'rtl'; }
  function rowSpot(part) { return 'left:' + (rowMirrored() ? 100 - part.x - part.w : part.x) + '%;top:' + part.y + '%;width:' + part.w + '%;height:' + part.h + '%'; }
  function rowLine(module) { return $('#studioCanvas .canvas-module[data-module-id="' + module.id + '"] .fx-table.is-own .fx-row:not(.fx-row-blank)'); }
  // the line round each thing of the first row, and the rest of the screen dimmed
  function drawRowLines() {
    const at = rowNow(), line = at && rowLine(at.module);
    if (!line) return;
    $('#studioCanvas').insertAdjacentHTML('beforeend', '<div class="cm-row-shade" aria-hidden="true"><i style="' + inPicture(line.closest('.canvas-module').getBoundingClientRect()) + '"></i></div>' +
      '<div class="cm-row" style="' + inPicture(line.getBoundingClientRect()) + '">' + at.row.parts.map(function (part) {
        const on = part === at.part;
        return '<div class="cm-row-part' + (on ? ' is-on' : '') + '" data-row-part="' + part.shows + '" title="' + rowName(part.shows, at.module) + '" style="' + rowSpot(part) + '">' +
          (on ? ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(function (side) { return '<i class="cm-handle cm-' + side + '" data-handle="' + side + '"></i>'; }).join('') : '') + '</div>';
      }).join('') + '</div>');
  }
  // True: the press was for the row. A press beside the list leaves the row, and
  // goes on as any other press on the picture.
  function rowDown(event) {
    // (a number that was typed is kept first, for the thing it was typed for)
    if (rowNow() && document.activeElement && document.activeElement.matches('[data-row-place]')) document.activeElement.blur();
    const at = rowNow();
    if (!at) return false;
    const mark = event.target.closest('.cm-row-part'), handle = event.target.closest('.cm-handle'), list = event.target.closest('.canvas-module');
    if (!mark) {
      if (!event.target.closest('.cm-row') && !(list && list.dataset.moduleId === at.module.id)) { rowOpen = null; renderCanvas(); renderEasyPanel(); return false; }
      event.preventDefault();
      // (the same thing of another flight picks it too)
      const same = event.target.closest('.fx-part[data-part]');
      rowOpen.part = same ? same.dataset.part : '';
      renderCanvas(); renderEasyPanel();
      return true;
    }
    event.preventDefault();
    const shows = mark.dataset.rowPart;
    if (rowOpen.part !== shows) { rowOpen.part = shows; renderCanvas(); renderEasyPanel(); }
    const room = $('#studioCanvas .cm-row').getBoundingClientRect();
    rowPress = { handle: handle ? handle.dataset.handle : '', x: event.clientX, y: event.clientY, origin: rowNow().part, least: rowNow().high, wide: room.width || 1, high: room.height || 1, moved: false, place: null, bad: false };
    pointerState.mode = 'row';   // (nothing is drawn again by itself meanwhile)
    $('#studioCanvas').setPointerCapture(event.pointerId);
    return true;
  }
  // Where the hand has it: in small steps, and pulled to the edges and middles of
  // the row and of its other things where it comes near one.
  function rowPulled(event, row) {
    const press = rowPress, was = press.origin, mirrored = rowMirrored(), guides = {};
    const dx = (event.clientX - press.x) / press.wide * 100 * (mirrored ? -1 : 1), dy = (event.clientY - press.y) / press.high * 100;
    const others = row.parts.filter(function (part) { return part.shows !== was.shows; });
    const near = function (axis, size, value, edges) {
      const reach = 6 / (axis === 'x' ? press.wide : press.high) * 100, step = axis === 'x' ? 0.25 : 1;
      let best = { far: reach, at: Math.round(value / step) * step, line: null };
      [0, 50, 100].concat(...others.map(function (part) { return [part[axis], part[axis] + part[size] / 2, part[axis] + part[size]]; })).forEach(function (line) {
        edges.forEach(function (edge) { const far = Math.abs(value + edge - line); if (far < best.far) best = { far: far, at: line - edge, line: line }; });
      });
      if (best.line != null) guides[axis] = best.line;
      return best.at;
    };
    const out = { x: was.x, y: was.y, w: was.w, h: was.h };
    if (!press.handle) {
      out.x = Math.min(100 - was.w, Math.max(0, near('x', 'w', was.x + dx, [0, was.w / 2, was.w])));
      out.y = Math.min(100 - was.h, Math.max(0, near('y', 'h', was.y + dy, [0, was.h / 2, was.h])));
    } else {
      // (in a row that runs from the right, the right-hand side is its start)
      const side = function (name) { return press.handle.indexOf(mirrored && (name === 'e' || name === 'w') ? { e: 'w', w: 'e' }[name] : name) !== -1; };
      const end = was.x + was.w, foot = was.y + was.h, least = Schema.rowLeast(was.shows, press.least);
      if (side('e')) out.w = Math.min(100, Math.max(was.x + least.w, near('x', 'w', end + dx, [0]))) - was.x;
      if (side('w')) { out.x = Math.max(0, Math.min(end - least.w, near('x', 'w', was.x + dx, [0]))); out.w = end - out.x; }
      if (side('s')) out.h = Math.min(100, Math.max(was.y + least.h, near('y', 'h', foot + dy, [0]))) - was.y;
      if (side('n')) { out.y = Math.max(0, Math.min(foot - least.h, near('y', 'h', was.y + dy, [0]))); out.h = foot - out.y; }
    }
    ['x', 'y', 'w', 'h'].forEach(function (key) { out[key] = Math.round(out[key] * 100) / 100; });
    press.guides = guides;
    return out;
  }
  function rowMove(event) {
    if (!rowPress.moved && Math.abs(event.clientX - rowPress.x) + Math.abs(event.clientY - rowPress.y) < 4) return;
    const at = rowNow();
    if (!at || !at.part) return;
    rowPress.moved = true;
    rowPress.place = rowPulled(event, at.row);
    const part = Object.assign({}, at.part, rowPress.place);
    rowPress.bad = rowMeetsAny(at.row, part);
    const mark = $('#studioCanvas .cm-row-part.is-on'), room = mark.parentElement;
    mark.setAttribute('style', rowSpot(part));
    mark.classList.toggle('is-bad', rowPress.bad);
    ['x', 'y'].forEach(function (axis) {
      let guide = room.querySelector('.cm-row-' + axis);
      const line = rowPress.guides[axis];
      if (line == null) { if (guide) guide.remove(); return; }
      if (!guide) { guide = document.createElement('i'); guide.className = 'cm-row-' + axis; room.appendChild(guide); }
      if (axis === 'x') guide.style.left = (rowMirrored() ? 100 - line : line) + '%'; else guide.style.top = line + '%';
    });
    // the same of every flight, as the TV draws it there
    const list = rowLine(at.module).closest('.canvas-module'), drawn = Render.rowPlace(part, Render.rowSizes(at.module, Object.assign(renderContext(), { screenParts: onPicture(placed()) }), at.row, !!$('.fx-page', list)));
    $$('.fx-row .fx-part[data-part="' + part.shows + '"]', list).forEach(function (cell) {
      drawn.place.split(';').forEach(function (rule) { const cut = rule.indexOf(':'); if (cut > 0) cell.style.setProperty(rule.slice(0, cut), rule.slice(cut + 1)); });
      const words = $('[data-fit]', cell);
      if (words) { words.removeAttribute('data-fit-from'); words.style.fontSize = drawn.size; }
    });
    Render.fitText($('#studioCanvas'));
  }
  function rowUp(event) {
    const press = rowPress;
    rowPress = null;
    pointerState.mode = null;
    // (a press that the system took back changes nothing)
    if (press.moved && press.place && event.type !== 'pointercancel' && rowNow() && placeInRow(press.place)) saveDraft();
    renderCanvas(); renderEasyPanel();
  }
  function rowKeys(event) {
    const at = rowNow();
    // (no flight on the picture: nothing is moved or taken off unseen)
    if (!rowLine(at.module)) return;
    const step = event.shiftKey ? 4 : 1, moves = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[event.key];
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); if (at.part) rowDo('off'); return; }
    if (!moves || !at.part) return;
    event.preventDefault();
    const part = at.part, x = Math.min(100 - part.w, Math.max(0, part.x + moves[0] * step * (rowMirrored() ? -1 : 1))), y = Math.min(100 - part.h, Math.max(0, part.y + moves[1] * step));
    if (x === part.x && y === part.y) { toast('It is at the edge of the row already.'); return; }
    if (!placeInRow({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 })) return;
    renderCanvas(); renderEasyPanel();
    saveDraft();
  }
  // typed on the panel, in hundredths of the row, for the thing its field is of
  function rowTyped(key, value, fact) {
    const of = function () { const at = rowNow(); return at && at.row.parts.find(function (part) { return part.shows === fact; }); };
    if (!of()) return;
    const number = Number(value), least = Schema.rowLeast(fact, rowNow().high), part = Object.assign({}, of());
    if (String(value).trim() !== '' && Number.isFinite(number)) {
      part[key] = key === 'w' || key === 'h' ? Math.min(100, Math.max(least[key], number)) : Math.max(0, number);
      if (key === 'x' || key === 'w') part.x = Math.min(part.x, 100 - part.w); else part.y = Math.min(part.y, 100 - part.h);
      if (placeInRow({ x: part.x, y: part.y, w: part.w, h: part.h }, fact)) saveDraft();
    }
    renderCanvas();
    // (the fields stay, with what was kept: the next one is typed in already)
    const kept = of();
    if (kept) $$('#easyPanel [data-row-place][data-row-of="' + fact + '"]').forEach(function (input) { input.value = kept[input.dataset.rowPlace]; });
  }
  // What is too small to be read on the TV: letters under 16 of the 1080 dots of
  // its short side, as they are drawn now.
  function rowSmall(at) {
    const canvas = $('#studioCanvas'), list = rowLine(at.module) && rowLine(at.module).closest('.canvas-module'), size = documentModel.canvas;
    if (!list || !canvas.clientWidth) return [];
    return at.row.parts.filter(function (part) {
      return part.shows !== 'logo' && $$('.fx-row .fx-part[data-part="' + part.shows + '"] [data-fit]', list).some(function (words) {
        return parseFloat(getComputedStyle(words).fontSize) / canvas.clientWidth * size.width < 16 / 1080 * Math.min(size.width, size.height) - 0.3;
      });
    }).map(function (part) { return rowName(part.shows, at.module); });
  }
  // what the panel says of the row on the picture, each time it is drawn
  function sayRow() {
    const line = $('#easyPanel [data-row-says]'), at = line && rowNow();
    if (!at) return;
    const small = rowLine(at.module) ? rowSmall(at) : [];
    line.textContent = !rowLine(at.module) ? 'No flight is on the picture now. Choose a moment with flights to move things.' :
      small.length ? 'Too small to read on a TV: ' + small.join(', ') + '. Make it larger, or show fewer flights.' : '';
    line.hidden = !line.textContent;
  }

  /* on the panel */

  // has it a colour that staff chose?
  function rowColoured(row) { return Schema.ROW_COLOURS.some(function (key) { return !!row[key] && row[key] !== Schema.ROW_TITLES[key]; }) || row.parts.some(function (part) { return !!(part.color || part.column); }); }
  const ROW_SAYS = '<p class="easy-line is-bad" data-row-says hidden></p>';
  function rowPanel(at) {
    const row = at.row, part = at.part, module = at.module, look = overrideTargetScene();
    const button = function (what, label, more) { return '<button type="button" class="easy-button" data-row-do="' + what + '"' + (more || '') + '>' + label + '</button>'; };
    const top = function (what, label, name) { return '<button type="button" class="easy-link board-up" data-row-do="' + what + '">← ' + label + '</button><h2>' + name + '</h2>' + (look ? '<p class="easy-in-look">What you change here is only in “' + escapeHTML(lookName(look)) + '”.</p>' : ''); };
    if (part) {
      const name = part.shows, words = name !== 'logo', always = Schema.rowAlways(module.type).indexOf(name) !== -1, tint = Schema.rowColumns(row).find(function (column) { return column.shows.indexOf(name) !== -1; }).colour;
      return top('up', 'The whole row', rowName(name, module)) +
        '<p class="easy-line">Move it in the first row, or pull its corners. Its letters are as high as its place.</p>' + ROW_SAYS +
        (words ? '<h3>Line up</h3>' + choiceRow('row-align', [['left', 'Left'], ['center', 'Middle'], ['right', 'Right']], part.align || 'left') +
          '<h3>Thickness</h3>' + choiceRow('row-weight', [['400', 'Thin'], ['700', 'Normal'], ['900', 'Bold']], String(part.weight || 700)) : '') +
        (name === 'gate' ? onOff('row-word', 'The word “' + rowName(name, module) + '” before it', part.word === true) : '') +
        (name === 'airline' ? onOff('row-art', 'As its own logo', part.art === true) : '') +
        (Schema.ROW_SIGNS.indexOf(name) !== -1 ? onOff('row-sign', 'In a coloured box', part.sign === true) : '') +
        (name === 'status' ? '<p class="easy-line">Its colour follows what it says.</p>' : words || part.sign ? '<h3>' + (part.sign ? 'Colour of the box' : 'Colour') + '</h3>' + swatches('row-color', part.color || (part.sign ? name === 'gate' ? '#f9c20b' : '' : name === 'gate' ? '' : row.ink || '#ffffff')) : '') +
        onOff('row-column', 'Colour the whole column', !!tint) + (tint ? swatches('row-column', tint) : '') +
        fold('row-exact', 'Exact place and size', '<div class="easy-two">' + PLACE.map(function (item) {
          return '<label class="easy-field"><span>' + item[1] + '</span><input type="number" inputmode="decimal" step="0.5" data-row-place="' + item[0] + '" data-row-of="' + name + '" value="' + part[item[0]] + '"></label>';
        }).join('') + '</div><p class="easy-line easy-under">In hundredths of the row.</p>') +
        (always ? '<p class="easy-line">It always stays: passengers need it.</p>' : '<div class="easy-row easy-part-foot">' + button('off', 'Take it off the row') + '</div>');
    }
    const out = Schema.ROW_FACTS.filter(function (fact) { return !row.parts.some(function (one) { return one.shows === fact; }); });
    return top('close', 'Back to the list', 'The row') + '<p class="easy-line">Move and stretch things in the first row. Every flight follows.</p>' + ROW_SAYS +
      '<h3>Start from</h3><div class="easy-rows">' + Templates.ROWS.map(function (one) {
        return '<button type="button" data-row-do="ready" data-row-of="' + one.id + '"><span aria-hidden="true">' + readyRow(one.id, module).parts.map(function (item) { return '<i class="is-' + item.shows + (item.sign ? ' is-sign' : '') + '" style="left:' + item.x + '%;top:' + item.y + '%;width:' + item.w + '%;height:' + item.h + '%"></i>'; }).join('') + '</span>' + READY_ROWS[one.id] + '</button>';
      }).join('') + '</div>' +
      '<h3>In the row</h3><div class="easy-row">' + row.parts.slice().sort(function (a, b) { return a.x - b.x || a.y - b.y; }).map(function (one) { return button('pick', rowName(one.shows, module), ' data-row-of="' + one.shows + '"'); }).join('') + '</div>' +
      (out.length ? '<h3>Add to the row</h3><div class="easy-row">' + out.map(function (fact) { return button('add', rowName(fact, module), ' data-row-of="' + fact + '"'); }).join('') + '</div>' : '') +
      '<h3>Colour of the rows</h3>' + swatches('row-ground', row.ground) + onOff('row-ground2', 'Every other row in another colour', !!row.ground2) + (row.ground2 ? swatches('row-ground2', row.ground2) : '') +
      '<h3>Colour of the words</h3>' + swatches('row-ink', row.ink || '#ffffff') +
      '<p class="easy-line easy-under">Words that could not be read are shown in white or dark. Late and cancelled flights keep their own colour.</p>' +
      (row.heads === false || row.heads === 'apart' ? '' : fold('row-heads', 'Colours of the titles', '<h3>Behind the titles</h3>' + swatches('row-headGround', row.headGround) + '<h3>Colour of the titles</h3>' + swatches('row-headInk', row.headInk || '#8ecae6'))) +
      (rowColoured(row) ? '<div class="easy-row">' + button('plain', 'The usual colours') + '</div>' : '') +
      '<h3>Corners</h3>' + choiceRow('row-round', [['none', 'Square'], ['usual', 'Soft'], ['pill', 'Round']], row.round || 'usual') +
      '<h3>Between the rows</h3>' + choiceRow('row-gap', [['none', 'Nothing'], ['usual', 'A little'], ['wide', 'More']], row.gap || 'usual') +
      onOff('row-heads', 'Titles above the list', row.heads !== false && row.heads !== 'apart') + (row.heads === 'apart' ? '<p class="easy-line easy-under">The titles are parts of their own now.</p>' : '') + onOff('row-caps', 'Capital letters', row.caps !== false) +
      onOff('row-states', 'Late, final call and cancelled: the whole row in a colour', row.states === true) +
      '<div class="easy-row easy-part-foot">' + button('usual', 'The usual list again') + '</div>';
  }

  /* ── Full-screen preview ───────────────────────────────────────────── */

  function openLivePreview() {
    if (onBoard()) { boardEditor.wholeScreen(); return; }
    const overlay = document.createElement('div');
    overlay.className = 'studio-preview-overlay';
    const ratio = documentModel.canvas.width / documentModel.canvas.height;
    const shown = renderContext({ editing: false, selectedId: null });
    overlay.innerHTML = '<div class="studio-preview-frame" style="aspect-ratio:' + documentModel.canvas.width + ' / ' + documentModel.canvas.height +
      ';--canvas-w:' + documentModel.canvas.width + ';width:min(94vw, calc(88vh * ' + ratio.toFixed(4) + '))" data-direction="' + shown.direction + '"></div>' +
      '<p>Press Esc or click to close</p>';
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

  /* ── The design that is open ───────────────────────────────────────── */

  function render() {
    $('#easyName').value = documentModel.name;
    renderSet(); renderCanvas(); renderEasyPanel();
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
    selectedModuleId = null;
    choosing = null;
    selectedScene = 'default';
    previewLanguage = mainLanguage();
    historyUndo = []; historyRedo = []; historySnapshot = documentSnapshot(); updateHistoryButtons();
    persistDraft();
    render();
    updateSaveState();
    if (message && view !== 'start') toast(message);
  }

  // The pictures to choose from: the ones of the site, and the ones uploaded
  // to the media library. Films are left out: a design shows pictures.
  const PICTURE_FILE = /\.(svg|png|jpe?g|webp|gif)$/i;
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
      api('POST', '/api/media-library/upload?category=ads&label=' + encodeURIComponent(fileName(file)), file, type).then(function (answer) {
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
      uploadPicture(file, fileName(file), kind).then(function (address) { if (address) then(address); });
    });
    input.click();
  }

  /* ── Saved for the airport (v24237) ────────────────────────────────── */
  // A design is kept on the server for its airport (workers/fids-proxy.js,
  // handleStudioSave and the rest), and what a TV plays is its published
  // version. This browser keeps a draft copy as it is edited, sent to the
  // server a moment later; a design that was only ever in this browser is
  // kept for the airport once somebody who may signs in. An Admin, or a Manager of
  // the airport, saves and publishes; a User opens and looks. A picture is
  // kept by its address in the media library or the asset library, never
  // pasted into the design. A design goes on a TV with the words staff typed
  // in every language its screen shows (Render.languagesOf), or not at all.
  const API = 'https://fids-proxy.n-leblanc1984.workers.dev';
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
  const cloud = { signedIn: false, who: '', role: '', canChange: false, loaded: false, failed: '', ended: false, docs: {}, boardDesigns: {}, saving: 0, error: '', refused: {}, screens: null, kit: { logo: '', pictures: [], colours: [], airport: '', whites: {}, airlines: {} }, sections: [], templates: [] };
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
    else notKept(model, answer.data && ofLooks(answer.data.error) || 'the server said no (' + answer.status + ')', answer.status === 429 || answer.status >= 500 ? 'again' : '');
  }
  // the server counts the looks of a design by its own word for them
  function ofLooks(why) {
    return String(why || '').replace(/^State \d+ name/, 'The name of a look').replace(/^State \d+ module \S+ /, 'In another look, the ').replace(/^State \d+ /, 'Another look ').replace(/\bstates\b/, 'looks');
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
  function wordIn(value, lang) { return value && typeof value === 'object' ? String(value[lang] || '') : ''; }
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
   * same, studioMissingWords): every look it can have, read as the canvas
   * draws it, so a part that a look switches on is asked for its words too. A
   * word is listed once, under the look it is written in ('' for the design),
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
    const block = (doc.modules || []).find(function (module) { const props = module.props || {}; return (module.type === 'image' || module.type === 'logo') && /^data:/i.test(props.src || '') || /^data:/i.test(props.behind && props.behind.picture || ''); });
    return block ? 'an image block' : '';
  }

  // v24308 - WHO BRINGS A PICTURE FROM THIS COMPUTER: an Admin, for every
  // airport as before, and a Manager for the airport they may change. What a
  // Manager brings is of that airport alone: its picker shows it, and an
  // Admin's there, and nobody else's (handleUploadLibraryItem).
  function mayBring() { return cloud.role === 'admin' || cloud.signedIn && cloud.canChange; }
  const MANAGER_MB = 10;
  /** A picture to the media library: its address, or '' with the reason said. */
  function uploadPicture(file, label, kind) {
    if (!cloud.signedIn) { toast('Sign in first. Then you can add your own pictures.'); return Promise.resolve(''); }
    if (!mayBring()) {
      toast('Only an Admin or a Manager of ' + documentModel.airport.iata + ' can add a picture.');
      return Promise.resolve('');
    }
    if (!PICTURE_TYPES.test(file.type || 'image/png')) { toast('A picture is a PNG, JPEG, SVG, WebP or GIF file.'); return Promise.resolve(''); }
    return fileShape(file).then(function (shape) {
      if (shape < 0) { toast('That file cannot be read as a picture.'); return ''; }
      return smallerPicture(file).then(function (ready) { return sendPicture(ready, label, kind); });
    });
  }
  // (by whole characters: half of one is no name for the server)
  function fileName(file) { return Array.from(String(file.name || '').replace(/\.[a-z0-9]+$/i, '')).slice(0, 80).join(''); }
  // the shape of a picture that is still on this computer: 0 when it is not
  // known, less when the file cannot be read as one
  function fileShape(file) {
    if (typeof Image !== 'function' || typeof URL !== 'function' || typeof URL.createObjectURL !== 'function') return Promise.resolve(0);
    const address = URL.createObjectURL(file), picture = new Image();
    return new Promise(function (done) {
      picture.onload = function () { done(picture.naturalWidth && picture.naturalHeight ? picture.naturalWidth / picture.naturalHeight : 0); };
      picture.onerror = function () { done(-1); };
      picture.src = address;
    }).then(function (shape) { URL.revokeObjectURL(address); return shape; });
  }
  const PICTURE_TYPES = /^image\/(png|jpeg|svg\+xml|webp|gif)$/;
  // v24324 - a photo of a camera is far larger than any TV, and a TV has to hold
  // all of it: it is sent at the size of the largest screen (4K)
  // (one that moves stays as it is: made smaller it would stand still. And so
  // does one that would only get heavier, as a drawing of few colours can)
  const PICTURE_MOST = 3840;
  function smallerPicture(file) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return Promise.resolve(file);
    return Promise.all([createImageBitmap(file), file.slice(0, 65536).text()]).then(function (known) {
      const picture = known[0], fit = PICTURE_MOST / Math.max(picture.width, picture.height);
      if (fit >= 1 || file.type !== 'image/jpeg' && /acTL|ANIM/.test(known[1])) return file;
      const sheet = document.createElement('canvas'), pen = sheet.getContext('2d');
      sheet.width = Math.max(1, Math.round(picture.width * fit)); sheet.height = Math.max(1, Math.round(picture.height * fit));
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(picture, 0, 0, sheet.width, sheet.height);
      const as = function (type) { return new Promise(function (done) { sheet.toBlob(function (blob) { done(blob && blob.type === type && blob.size < file.size ? blob : null); }, type, 0.9); }); };
      return as(file.type).then(function (same) { return same || as('image/webp'); }).then(function (ready) { return ready || file; });
    }).catch(function () { return file; });
  }
  function sendPicture(file, label, kind) {
    const type = file.type || 'image/png', admin = cloud.role === 'admin', iata = documentModel.airport.iata;
    if (!admin && file.size > MANAGER_MB * 1048576) { toast('That picture is too big. It can be ' + MANAGER_MB + ' MB at most.'); return Promise.resolve(''); }
    // (the server takes a drawing, an SVG, as a logo only)
    const as = type === 'image/svg+xml' ? 'airport-logo' : kind || 'airport-logo';
    return api('POST', '/api/media-library/upload?category=' + encodeURIComponent(as) + '&label=' + encodeURIComponent(label) + (admin ? '' : '&airport=' + encodeURIComponent(iata)), file, type).then(function (answer) {
      if (answer.status !== 200 || !answer.data.item || !answer.data.item.url) { toast(cloudRefusal(answer, 'Not added')); return ''; }
      if (admin) mediaLibrary = null; else if (iata === documentModel.airport.iata) cloud.kit.pictures = [answer.data.item].concat(cloud.kit.pictures);
      return answer.data.item.url;
    });
  }

  // v24308 - WHAT THE STUDIO KEEPS FOR THE AIRPORT beside its designs: the
  // logo of the company that runs the screens, one for all of them (the piece
  // "Your logo"), and the pictures its Managers brought. The server has both
  // (/api/studio/kit); a TV reads the logo with its design.
  function readKit() {
    const iata = documentModel.airport.iata;
    return api('GET', '/api/studio/kit/' + encodeURIComponent(iata)).then(function (answer) {
      if (answer.status !== 200 || iata !== documentModel.airport.iata) return;
      cloud.kit = { logo: Render.safePicture(answer.data.logo) ? answer.data.logo : '', pictures: Array.isArray(answer.data.pictures) ? answer.data.pictures.filter(function (item) { return item && PICTURE_FILE.test(item.url || ''); }) : [], colours: hexes(answer.data.colours) };
      takeLogos(answer.data);
      if (view !== 'start' && !pointerState.mode) { renderCanvas(); renderEasyPanel(); }
    });
  }
  // v24328 - the colours of the airport, beside the usual ones wherever a colour
  // is picked (eight at most): kept by whoever may change the airport
  function hexes(list) { return Array.isArray(list) ? list.filter(function (one) { return /^#[0-9a-f]{6}$/.test(one); }) : []; }
  function keepColour(colour, kept) {
    const iata = documentModel.airport.iata;
    // (the one colour alone is sent: others may have changed the list since, or it
    // could not be read here)
    api('PUT', '/api/studio/kit/' + encodeURIComponent(iata), { colour: colour, keep: kept }).then(function (answer) {
      if (answer.status !== 200) { toast(cloudRefusal(answer, 'The colour was not kept')); return; }
      if (iata !== documentModel.airport.iata) return;
      cloud.kit.colours = hexes(answer.data.colours);
      panelAgain();
      toast(kept ? 'It is one of your colours now.' : 'It is out of your colours. Nothing on your screens changes.');
    });
  }
  // Another logo for the company. One that is there already is on screens that
  // passengers look at: the change is asked first.
  // v24329 - THE OTHER LOGOS OF AN AIRPORT, kept with that of the company: one of
  // its own for every screen that is made here, the white one that goes with a
  // logo, and another logo for an airline. Each change is sent alone, and what
  // the server answers is what is kept.
  function takeLogos(data) { Object.assign(cloud.kit, Render.kitOf(data && data.kit)); }
  function keepLogos(sent, said, then) {
    const iata = documentModel.airport.iata;
    easyClose();
    api('PUT', '/api/studio/kit/' + encodeURIComponent(iata), sent).then(function (answer) {
      if (answer.status !== 200) { toast(cloudRefusal(answer, 'The logo was not kept')); return; }
      if (iata !== documentModel.airport.iata) return;
      cloud.kit.logo = Render.safePicture(answer.data.logo) ? answer.data.logo : '';
      const again = 'airport' in sent && documentModel.modules.some(isBareHeader);
      asOneHead(function () { takeLogos(answer.data); });
      if (then) then(); else if (again) saveDraft();
      renderCanvas(); panelAgain();
      if (said) toast(said);
    });
  }
  function logoOfAirport() { return Render.airportLogo({ airport: airportContext, brandLogo: documentModel.brand && documentModel.brand.logo || cloud.kit.airport }); }
  // the logo that stands here in its colours, and the white one that goes with it
  function colourLogo(module) { return Render.safePicture(module.props.src) ? module.props.src : isOwnLogo(module) ? cloud.kit.logo : module.props.logoAs === 'name' ? '' : logoOfAirport() || ''; }
  function whiteHere(module) { return Render.whiteFor(colourLogo(module), { kit: cloud.kit }, isOwnLogo(module) || !!module.props.src); }
  // This one on every screen of the airport, or that of the boards again: both
  // are seen by passengers at once, so both are asked first.
  // It is seen on something light and on something dark first: a dark logo is lost
  // on most screens, and its white version can be chosen right there.
  function logoEverywhere(module) {
    const iata = documentModel.airport.iata, src = module.props.src, of = documentModel.id;
    lookOfPicture(src).then(function (look) {
      if (documentModel.id !== of) return;
      const white = Render.whiteFor(src, { kit: cloud.kit }, true), lost = look.onDark && !white;
      const sample = function (ground, picture, label) { return '<div class="easy-logo-sample is-' + ground + '"><img src="' + escapeHTML(picture) + '" alt=""><small>' + label + '</small></div>'; };
      const line = look.boxed ? 'It has a white box round it. One with a clear background is better.' : lost ? 'It is hard to see on something dark, and most screens are dark.' : look.onLight ? 'It is hard to see on something light.' : '';
      easyWindow('Use it on every screen of ' + iata + '?', '<p>Every screen made here shows it in place of the airport logo, the TVs too. The flight boards keep theirs. So does a screen with a logo of its own.</p>' +
        sample('dark', white || src, white ? 'On something dark, its white version' : 'On something dark') + sample('light', src, 'On something light') + (line ? '<p class="easy-error" role="alert">' + line + '</p>' : ''),
      [['Cancel', easyClose]].concat(lost ? [['Choose its white version', function () { chooseWhite(module, function () { logoEverywhere(module); }); }]] : [], [['Use it', function () {
        keepLogos({ airport: src }, 'Every screen of ' + iata + ' made here has it now.', function () {
          // (this screen too: what it had of its own in that place goes)
          const now = moduleById(module.id);
          if (now && now.props.src === src) { commitProp(now, 'src', null); if (now.props.logoAs === 'name') commitProp(now, 'logoAs', null); }
          if (documentModel.brand && documentModel.brand.logo) documentModel.brand.logo = '';
          saveDraft();
        });
      }, 'go']]));
    });
  }
  function logoNowhere(own) {
    const iata = escapeHTML(documentModel.airport.iata);
    easyWindow('Take it off every screen?', '<p>' + (own ? 'No screen of ' + iata + ' shows your logo then, until you choose one again.' : 'Every screen of ' + iata + ' shows the logo of the boards again, the TVs too.') + '</p>', [['Cancel', easyClose], ['Take it off', function () {
      keepLogos(own ? { logo: '' } : { airport: '' }, own ? 'Your logo is off every screen.' : 'The logo of the boards is back.');
    }, 'bad']]);
  }
  function chooseWhite(module, then) {
    const src = colourLogo(module);
    openAssetPicker(function (path) {
      keepLogos({ white: { src: src, white: path } }, 'Its white version is kept for ' + documentModel.airport.iata + '.', function () { const now = moduleById(module.id); if (now) { commitChoice(now, 'white', true, false); saveDraft(); } if (then) then(); });
    }, '', null, { logo: true, title: 'Choose its white version', line: 'It shows wherever this logo stands on something dark.' });
  }

  // ANOTHER LOGO FOR AN AIRLINE, on every screen made here: its square, its name,
  // and its name in white. Seen large and in a row before it is used; one with a
  // white box round it is turned down here, where it would stand in every row.
  const AIRLINE_CUTS = [['square', 'Its sign', 'A square picture, for the lists and the gates.'], ['name', 'Its name', 'Its lettering, for something light.'], ['nameWhite', 'Its name in white', 'The same lettering, for something dark.']];
  function airlineSaid(code) { return (window.FIDS_SHARED_AIRLINE || {})[code] || code; }
  function airlineLogoNow(code, cut) {
    const own = (cloud.kit.airlines[code] || {})[cut];
    if (own) return own;
    return Render.airlineLogoOf(code, cut, cloud.kit);
  }
  function airlineLogos(given) {
    const code = given || airlineHere(), own = cloud.kit.airlines[code] || {}, name = airlineSaid(code);
    const line = function (item) {
      const now = airlineLogoNow(code, item[0]);
      return '<div class="easy-airline-logo"><span class="is-' + (item[0] === 'name' ? 'light' : 'dark') + '">' + (now ? '<img src="' + escapeHTML(now) + '" alt="">' : '<small>None yet</small>') + '</span><div><strong>' + item[1] + '</strong><small>' + item[2] + '</small>' +
        '<div class="easy-row"><button type="button" class="easy-button" data-logo-cut="' + item[0] + '">Choose another</button>' + (own[item[0]] ? '<button type="button" class="easy-button" data-logo-back="' + item[0] + '">Ours again</button>' : '') + '</div></div></div>';
    };
    easyWindow('Logos of the airlines', '<p>Every screen of ' + escapeHTML(documentModel.airport.iata) + ' made here shows them, the TVs too. The flight boards keep theirs.</p>' +
      '<div class="easy-field"><label for="easyLogoAirline">Which airline?</label><select id="easyLogoAirline" data-first>' + airlineOptions(code).replace('<option value="">All airlines</option>', '') + '</select></div>' + AIRLINE_CUTS.map(line).join(''), [['Done', easyClose, 'go']]);
    $('#easyLogoAirline').addEventListener('change', function () { airlineLogos(this.value); });
    $$('#easyDialogBody [data-logo-cut]').forEach(function (button) { button.addEventListener('click', function () { pickAirlineLogo(code, button.dataset.logoCut, name); }); });
    $$('#easyDialogBody [data-logo-back]').forEach(function (button) {
      button.addEventListener('click', function () { keepLogos({ airline: cutOf(code, button.dataset.logoBack, '') }, name + ' has our logo again.', function () { airlineLogos(code); }); });
    });
  }
  function cutOf(code, cut, path) { const out = { code: code }; out[cut] = path; return out; }
  // the airline of the flight on the picture, or the one of the check-in screen
  function airlineHere() {
    const picked = airlineNow(), choices = Object.keys(window.FIDS_SHARED_AIRLINE || {}), row = baseRows(documentModel.family === 'bids' ? 'arrivals' : 'departures')[0];
    const code = picked ? choices.indexOf(picked) !== -1 ? picked : choices.find(function (one) { return airlineKey(one) === airlineKey(picked); }) : row && String(row[0]).slice(0, 2);
    return choices.indexOf(code) !== -1 ? code : choices[0] || '';
  }
  function pickAirlineLogo(code, cut, name) {
    easyClose();
    openAssetPicker(function (path) {
      lookOfPicture(path).then(function (look) {
        const boxed = look.boxed, lost = cut === 'name' ? look.onLight && 'light' : look.onDark && 'dark', light = cut === 'name', sample = function (ground, label) { return '<div class="easy-logo-sample is-' + ground + '"><img src="' + escapeHTML(path) + '" alt="">' + (cut === 'square' ? '<span><img src="' + escapeHTML(path) + '" alt="">' + escapeHTML(name) + '</span>' : '') + '<small>' + label + '</small></div>'; };
        easyWindow('Use it for ' + name + '?', '<p>Every screen of ' + escapeHTML(documentModel.airport.iata) + ' made here shows it for the flights of ' + escapeHTML(name) + '.</p>' + (light ? sample('light', 'On something light') : sample('dark', 'On something dark')) + (cut === 'square' ? sample('light', 'On something light') : '') +
          (boxed ? '<p class="easy-error" role="alert">This logo has a white box round it. Choose one with a clear background.</p>' : lost ? '<p class="easy-error" role="alert">It is hard to see on something ' + lost + '.' + (lost === 'dark' ? ' Most lists are dark.' : '') + '</p>' : cut === 'square' && look.wide ? '<p class="easy-error" role="alert">It is wide, so it is very small in a list. A square one is better.</p>' : ''), [['Back', function () { airlineLogos(code); }], ['Use it', function () {
          keepLogos({ airline: cutOf(code, cut, path) }, name + ' has its new logo.', function () { airlineLogos(code); });
        }, 'go', boxed]]);
      });
    }, code, null, { logo: true, title: 'Choose a logo for ' + name, line: 'Every screen of ' + documentModel.airport.iata + ' made here shows it.' });
  }
  // (the dots of a picture, four numbers each, `side` of them in a row)
  function looksLike(dots, side) {
    const at = function (x, y) { const i = (y * side + x) * 4; return [dots[i], dots[i + 1], dots[i + 2], dots[i + 3]]; };
    const boxed = [[1, 1], [side - 2, 1], [1, side - 2], [side - 2, side - 2]].every(function (place) { const dot = at(place[0], place[1]); return dot[3] > 240 && Math.min(dot[0], dot[1], dot[2]) > 235; });
    let all = 0, dark = 0, light = 0;
    for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) {
      const dot = at(x, y), shine = (0.299 * dot[0] + 0.587 * dot[1] + 0.114 * dot[2]) / 255;
      if (dot[3] < 100) continue;
      all += 1; if (shine < 0.3) dark += 1; if (shine > 0.85) light += 1;
    }
    return { boxed: boxed, onDark: all > 0 && all < side * side * 0.97 && dark / all > 0.8, onLight: all > 0 && all < side * side * 0.97 && light / all > 0.8 };
  }
  // has the picture a white box round it, and is most of it lost on something
  // dark (onDark) or light (onLight)? All false where nobody can tell (a picture
  // of another site that does not let itself be read)
  function lookOfPicture(address) {
    const nothing = { boxed: false, onDark: false, onLight: false };
    return new Promise(function (done) {
      if (!address || typeof Image !== 'function') { done(nothing); return; }
      const picture = new Image(), late = setTimeout(function () { done(nothing); }, 3000), side = 24;
      picture.crossOrigin = 'anonymous';
      picture.onerror = function () { clearTimeout(late); done(nothing); };
      picture.onload = function () {
        clearTimeout(late);
        try {
          const canvas = document.createElement('canvas'), draw = canvas.getContext('2d', { willReadFrequently: true });
          canvas.width = canvas.height = side;
          draw.drawImage(picture, 0, 0, side, side);
          done(Object.assign(looksLike(draw.getImageData(0, 0, side, side).data, side), { wide: picture.naturalWidth > picture.naturalHeight * 1.8 }));
        } catch (error) { done(nothing); }
      };
      picture.src = address;
    });
  }
  function chooseOwnLogo(then) {
    const iata = documentModel.airport.iata;
    openAssetPicker(function (path) {
      const keep = function () {
        easyClose();
        api('PUT', '/api/studio/kit/' + encodeURIComponent(iata), { logo: path }).then(function (answer) {
          if (answer.status !== 200) { toast(cloudRefusal(answer, 'The logo was not kept')); return; }
          if (iata !== documentModel.airport.iata) return;
          cloud.kit.logo = Render.safePicture(answer.data.logo) ? answer.data.logo : '';
          takeLogos(answer.data);
          renderCanvas(); renderEasyPanel(true);
          toast('Your logo is kept for ' + iata + '.');
          if (then) then();
        });
      };
      if (!cloud.kit.logo || cloud.kit.logo === path) { keep(); return; }
      easyWindow('Change your logo?', '<p>Every screen of ' + escapeHTML(iata) + ' that has it shows the new one, the TVs too.</p>', [['Cancel', easyClose], ['Change it', keep, 'go']]);
    }, '', null, { title: cloud.kit.logo ? 'Change your logo' : 'Choose your logo', line: 'The picture you pick becomes the logo of your company on every screen of ' + iata + ' that has it, the TVs too.' });
  }
  // v24322 - ANOTHER LOGO IN THIS ONE PLACE: the part keeps its address
  // (props.src), in the place of the one before, whole in its box: nothing beside
  // it is covered, and back again is where it was. In another look, in that look
  // only ('none': the logo of the airport, where the usual look has another one).
  function chooseLogoHere(module) {
    openAssetPicker(function (path) { wearLogo(module, path); }, '', null, { logo: true, title: 'Choose another logo', line: 'Only this logo changes. Other screens keep theirs.' });
  }
  function wearLogo(module, path) {
    commitProp(module, 'src', path);
    renderCanvas(); renderEasyPanel(true); saveDraft();
    if (path && path !== 'none') lookOfPicture(path).then(function (look) { if (look.boxed) toast('This logo has a white box round it. One with a clear background looks better.'); });
  }
  // the one it has of its own in this look, or in the usual one
  function logoHere(module) {
    const entry = overrideTargetScene() ? moduleOverride(module.id) : selectedModuleBase(module);
    return entry && entry.props && entry.props.src || '';
  }

  /* ── WHAT IS BEHIND A PART (v24322) ────────────────────────────────────
     A colour of their own or a picture behind words, a clock, a piece of the
     flight and a logo, and a picture in a Colour box (props.behind,
     studio-schema.js behindOf). It takes the place of the ready grounds
     (props.surface, and props.plate of a logo): only one of them is kept. */
  function keepBehind(module, value) {
    if (value) {
      ['surface', 'plate'].forEach(function (key) { commitChoice(module, key, 'none', 'none'); });
      // another look that has a ready ground of its own, or none, stays so
      if (!overrideTargetScene()) (documentModel.scenes || []).forEach(function (scene) {
        const its = scene.overrides && scene.overrides[module.id], props = its && its.props;
        if (props && !props.behind && [props.surface, props.plate].some(Boolean)) props.behind = 'none';
      });
      commitProp(module, 'behind', value);
    } else commitChoice(module, 'behind', 'none', 'none');
  }
  function roomBehind(module) {
    const others = Schema.behindPictures(documentModel).filter(function (id) { return id !== module.id; });
    if (others.length < Schema.BEHIND.pictures) return true;
    toast(PICTURES_MOST);
    return false;
  }
  function setBehind(module, path) {
    const now = effectiveModuleById(module.id) || module, was = Schema.behindOf(now.type, now.props);
    keepBehind(module, { picture: path, shade: was && was.picture ? was.shade : Schema.behindLeast(now.type, now.props) });
  }
  function pictureBehind(module) {
    if (!roomBehind(module)) return;
    openAssetPicker(function (path) { setBehind(module, path); renderCanvas(); renderEasyPanel(true); saveDraft(); });
  }
  const FOCUS_NAMES = { nw: 'Top left', n: 'Top', ne: 'Top right', w: 'Left', c: 'Middle', e: 'Right', sw: 'Bottom left', s: 'Bottom', se: 'Bottom right' };
  // how a picture stands there: how dark, and which part of it
  function pictureLines(module, its) {
    const least = Schema.behindLeast(module.type, module.props), box = module.type === 'box';
    const button = function (what, label) { return '<button type="button" class="easy-button" data-easy="' + what + '">' + label + '</button>'; };
    return '<div class="easy-row">' + button('behind-picture', 'Choose another picture') + (box ? button('no-behind', 'Take it out') : '') + '</div>' +
      (least > 60 ? '<p class="easy-line">It is always dark, so that the status is read on it.</p>'
        : darkerRow('shade', (least ? [] : [['0', 'No']]).concat([['60', 'A little'], ['72', 'More'], ['85', 'A lot']]), its.shade)) + focusRow('focus', its.focus);
  }
  function darkerRow(name, items, shade) { return '<h3>Make it darker</h3>' + choiceRow(name, items, nearest(items.map(function (item) { return Number(item[0]); }), shade)); }
  function focusRow(name, now) {
    return '<h3>Which part shows?</h3><div class="easy-focus" role="group">' + Schema.BEHIND.focus.map(function (place) {
      return '<button type="button" data-choice="' + name + '" data-value="' + place + '" aria-pressed="' + (place === now) + '" aria-label="' + FOCUS_NAMES[place] + '" title="' + FOCUS_NAMES[place] + '"></button>';
    }).join('') + '</div>';
  }

  /* ── A LINE ROUND A PART, ITS CORNERS, AND HOW A PICTURE SHOWS (v24325) ──
     The line and the corners are props.frame (studio-schema.js frameOf); a box,
     a picture, a photo and the Earth keep their corners in props.radius. A
     picture, a photo and the background are made darker, and where a picture is
     cut to the shape of its place staff say which part of it stays. */
  const DARKER = [['0', 'No'], ['30', 'A little'], ['50', 'More'], ['70', 'A lot']];
  const LINES_ROUND = [['0', 'None'], ['0.15', 'Thin'], ['0.5', 'Thick']];
  const ROUNDNESS = [['0', 'Square'], ['0.6', 'Soft'], ['2', 'Round']];
  function numbersOf(items) { return items.map(function (item) { return Number(item[0]); }); }
  function keptFocus(value) { return Schema.BEHIND.focus.indexOf(value) === -1 ? 'c' : value; }
  function keepFrame(module, change) {
    const now = effectiveModuleById(module.id) || module, its = Object.assign({}, Schema.frameOf(now.type, now.props), change);
    if (!its.line) { delete its.line; delete its.colour; } else if (!its.colour) its.colour = '#ffffff';
    if (Object.keys(its).length) commitProp(module, 'frame', its); else commitChoice(module, 'frame', 'none', 'none');
  }
  function frameLines(module) {
    const type = module.type, props = module.props, its = Schema.frameOf(type, props) || {}, own = Schema.FRAME.rounded.indexOf(type) !== -1;
    const ground = !!Schema.behindOf(type, props) || [props.surface, props.plate].some(function (value) { return !!value && value !== 'none'; });
    // (words on nothing have no corners to see)
    const bare = !own && !its.line && !ground && Schema.BEHIND.types.indexOf(type) !== -1 && !Schema.rowAlways(type).length, round = own ? Number(props.radius) || 0 : its.round === undefined ? (ground ? 0.6 : 0) : its.round;
    return '<h3>Line round it</h3>' + choiceRow('frame-line', LINES_ROUND, nearest(numbersOf(LINES_ROUND), its.line || 0)) +
      (its.line ? '<h3>Colour of the line</h3>' + swatches('frame-line', its.colour) : '') + (bare ? '' : '<h3>Corners</h3>' + choiceRow('frame-round', ROUNDNESS, nearest(numbersOf(ROUNDNESS), round)));
  }
  // a check-in screen draws its own cards: a line is for what staff put on it
  function mayFrame(module) { return documentModel.family !== 'checkin' || ['image', 'box', 'advertisement', 'head-piece'].indexOf(module.type) !== -1; }
  // (a line, in pixels of the screen)
  const THICK = [['3', 'Thin'], ['6', 'Normal'], ['12', 'Thick']];
  function lineFlat(module) { return module.layout.h * documentModel.canvas.height <= module.layout.w * documentModel.canvas.width; }
  function thickness(module) {
    const flat = lineFlat(module), now = flat ? module.layout.h * documentModel.canvas.height / 100 : module.layout.w * documentModel.canvas.width / 100;
    return '<h3>Thickness</h3>' + choiceRow('thick', THICK, nearest(numbersOf(THICK), now));
  }
  // as thick as that, round its own middle
  function thicken(module, pixels) {
    const now = effectiveModuleById(module.id) || module, to = Object.assign({}, now.layout), flat = lineFlat(now), size = flat ? 'h' : 'w', at = flat ? 'y' : 'x';
    to[size] = pixels / (flat ? documentModel.canvas.height : documentModel.canvas.width) * 100; to[at] += (now.layout[size] - to[size]) / 2;
    commitLayout(module, clampLayout(to, moduleKeepsSafe(module), module));
  }
  function isThin(module) { return module.type === 'box' && Math.min(module.layout.w, module.layout.h) < 1.5; }
  function groundLines(module) {
    const its = Schema.behindOf(module.type, module.props);
    return !its ? '' : its.picture ? pictureLines(module, its) : '<h3>Colour behind it</h3>' + swatches('behind', its.colour);
  }
  // words in a colour that is lost there are drawn in another one: it is said
  function inkLine(module) {
    const wanted = module.props.color, set = function (part) { return !!Schema.behindOf(part.type, part.props) || part.props.fillFrom === Schema.CARD_COLOUR; };
    const ink = wanted && (set(module) || documentModel.modules.some(set) || looksOf(documentModel).some(function (look) { return Object.keys(look.overrides).some(function (id) { const its = look.overrides[id].props; return !!its && !!its.behind; }); })) ? Render.inkBehind(module, wanted, documentModel, renderContext()) : wanted;
    return ink === wanted ? '' : '<p class="easy-line easy-under">That colour cannot be read here. The words show in ' + (ink === '#ffffff' ? 'white' : 'a dark colour') + '.</p>';
  }
  function takeOut(id, then) {
    easyWindow('Take this picture out?', '<p>It goes from the pictures of ' + escapeHTML(documentModel.airport.iata) + ' for good.</p>', [['Cancel', easyClose], ['Take it out', function () {
      easyBusy('One moment…');
      api('DELETE', '/api/media-library/' + encodeURIComponent(id)).then(function (answer) {
        easyClose();
        if (answer.status !== 200) { toast(cloudRefusal(answer, 'Not taken out')); return; }
        cloud.kit.pictures = cloud.kit.pictures.filter(function (item) { return item.id !== id; });
        toast('Taken out.');
        then();
      });
    }, 'bad']]);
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
      updateSaveState(); renderAccount();
      return false;
    });
  }

  function cloudSave(doc) {
    const model = doc || documentModel;
    const iata = model.airport.iata;
    if (!cloud.canChange) return Promise.resolve(false);
    return readyForCloud(model).then(function (ready) {
      if (!ready) return false;
      cloud.saving += 1; renderAccount();
      return api('PUT', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(model.id), { document: model }).then(function (answer) {
        cloud.saving -= 1;
        if (answer.status !== 200) {
          refusedSave(model, answer);
          updateSaveState(); renderAccount();
          return false;
        }
        nowKept(model);
        cloud.docs[model.id] = { id: model.id, name: model.name, family: model.family, base: model.base, updatedAt: Number(answer.data.updatedAt) || Date.now(), published: answer.data.published || null };
        keepCopy('designs', model.id, cloud.docs[model.id].updatedAt, answer.data.document);
        markSynced(model, answer.data.updatedAt);
        adoptZone(model, answer.data.document);
        delete createdHere[model.id];
        updateSaveState(); renderAccount();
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
    updateSaveState();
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
      cloud.kit = { logo: '', pictures: [], colours: [], airport: '', whites: {}, airlines: {} }; cloud.sections = []; cloud.templates = [];
      cloud.loaded = true; cloud.canChange = false; cloud.docs = {}; cloud.boardDesigns = {}; cloud.refused = {}; cloud.who = ''; cloud.role = ''; cloud.screens = null;
      updateSaveState(); renderAccount(); renderAlarm();
      return Promise.resolve();
    }
    const iata = documentModel.airport.iata;
    return Promise.all([api('GET', '/api/me'), api('GET', '/api/studio/designs/' + encodeURIComponent(iata))]).then(function (answers) {
      const me = answers[0], list = answers[1];
      if (me.status === 401 || list.status === 401) {
        if (Sign) Sign.logout();
        cloud.signedIn = false; cloud.canChange = false; cloud.docs = {}; cloud.sections = []; cloud.templates = []; cloud.refused = {}; cloud.ended = true;
        toast('The sign-in has ended. Sign in again to save for the airport.');
      } else if (list.status !== 200) {
        cloud.failed = cloudRefusal(list, 'The designs of ' + iata + ' could not be read');
      } else {
        cloud.failed = ''; cloud.ended = false;
        cloud.who = me.data.displayName || me.data.username || '';
        cloud.role = me.data.role || '';
        cloud.docs = list.data.docs || {};
        cloud.boardDesigns = siteKept(list.data.boardDesigns); cloud.boardBand = list.data.boardBand || '';
        cloud.canChange = !!list.data.canChange;
        readKit(); readKept();
        // the TVs of the airport, for what plays where
        if (cloud.canChange) loadScreensList().then(function () { if (view === 'start') renderStart(); });
      }
      cloud.loaded = true;
      updateSaveState(); renderAccount(); renderAlarm();
      if (cloud.signedIn) readAlarm();
      if (view === 'start') { dropUnchanged(); renderStart(); }
      // the designs only in this browser are kept for the airport without a
      // question, while whoever signed in goes on
      if (cloud.signedIn && !cloud.failed) return settleOpenDocument().then(saveLocalQuietly);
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
    // (and of no set: the other screens of it are the airport's)
    const own = function (entry) { entry.id = id; delete entry.set; if (!entry.name || entry.name === theirs) entry.name = copyName; return entry; };
    const step = function (snapshot) { return JSON.stringify(own(JSON.parse(snapshot))); };
    own(documentModel);
    historyUndo = historyUndo.map(step);
    historyRedo = historyRedo.map(step);
    historySnapshot = documentSnapshot();
    // the list shows the one of the airport again, as the airport keeps it
    writeDocuments(loadDocuments().filter(function (entry) { return entry && entry.id !== was; }));
    noteChange(was, false);
    $('#easyName').value = documentModel.name;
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
      const differs = snapshotOf(fresh) !== documentSnapshot();
      if (differs && !cloud.canChange && changedHere()[id]) {
        ownCopy(); persistDraft(); updateSaveState();
        if (view === 'start') renderStart();
        return;
      }
      if (differs) adoptDocument(fresh, cloud.canChange ? 'Opened the newer copy saved for ' + documentModel.airport.iata + '.' : 'Opened the copy saved for ' + documentModel.airport.iata + ' (look only).');
      markSynced(documentModel, answer.data.updatedAt || saved.updatedAt);
    });
  }

  function signInDialog() {
    const iata = documentModel.airport.iata;
    signInWindow('Sign in', 'Use the name and password of the boards and the settings page.', function () {
      easyClose();
      toast(cloud.failed ? cloud.failed : cloud.canChange ? 'Signed in. Your designs are kept for ' + iata + '.' : 'Signed in. You can open and look at the designs of ' + iata + '.');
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
      if (!ready) return false;
      cloud.saving += 1; renderAccount();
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
          updateSaveState(); renderAccount();
          return false;
        }
        if (!taken) {
          refusedSave(model, answer);
          cloud.error = cloudRefusal(answer, 'Not published');
          updateSaveState(); renderAccount();
          return false;
        }
        cloud.docs[id].published = { version: answer.data.version, publishedAt: answer.data.publishedAt };
        keepCopy('live', id, answer.data.version, answer.data.document);
        publishLocalCopy(documentModel, answer.data.version);
        updateSaveState(); renderAccount();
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

  function updateSaveState() {
    const iata = documentModel.airport.iata;
    const saved = cloud.docs[documentModel.id];
    const refused = cloud.refused[documentModel.id];
    const problem = refused ? notKeptLine(refused, iata) : '';
    const look = !refused && !!saved && !cloud.canChange;
    $('#easyKeep').hidden = !cloud.canChange;
    const easy = $('#easySaved');
    // (a change that waits its moment is not with the server yet)
    easy.textContent = untouched() ? 'Nothing changed yet' : refused ? 'Not saved' : cloud.saving || cloudTimer ? 'Saving…' : look ? 'Look only' : saved ? 'Saved' : 'Saved on this computer';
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
    if (site) { $('#easyBehindText').textContent = SITE_OLDER; $('#easyBehindGo').textContent = SITE_UPDATE; }
    else if (behind.length) { $('#easyBehindText').textContent = behindLine(behind); $('#easyBehindGo').textContent = sendWords(behind); }
  }

  // A copy of the published version in this browser: by it the editor knows
  // whether the TVs have the design as it is on screen (the TVs read the
  // server's).
  function publishLocalCopy(model, version) {
    const store = readPublished();
    store[model.id] = { version: version, publishedAt: new Date().toISOString(), document: JSON.parse(JSON.stringify(model)) };
    try { localStorage.setItem(publishedStorageKey(), JSON.stringify(store)); } catch (error) {}
  }

  /* ── The TVs of the airport ────────────────────────────────────────── */
  // v24237 — the real screens of the airport (the Screens list of the
  // settings page, GET /api/screens): the normal board, or a published design
  // of the airport made for that kind of screen (PUT IT ON A TV below). The
  // same choice is on the settings page.

  const BOARD_WORDS = { fids: 'Departures and arrivals', gids: 'Gate', bids: 'Baggage', checkin: 'Check-in' };
  // what a TV shows without a design; Check-in has no board of its own
  const SHOWS = { fids: 'the flight list', gids: 'its gate', bids: 'the baggage list', checkin: 'the flight list', traffic: 'the planes map' };

  // a TV as the server keeps it. v24278 — `before`: the line it had, while a
  // design of another kind plays on it (screenLineBefore in fids-proxy.js)
  function tvLine(code, raw) {
    const part = function (line) { return { board: String(line.board || ''), gate: String(line.gate || ''), belt: String(line.belt || ''), choices: line.choices && typeof line.choices === 'object' && !Array.isArray(line.choices) ? line.choices : null }; };
    return Object.assign({ code: code, name: String(raw.name || code), airport: String(raw.airport || ''), design: String(raw.design || ''), designBase: String(raw.designBase || ''),
      before: raw.before && BOARD_WORDS[raw.before.board] ? part(raw.before) : null, hours: Hours.clean(raw.hours),
      wall: raw.wall && raw.wall.id ? { id: String(raw.wall.id), at: Number(raw.wall.at) || 0 } : null }, part(raw));
  }
  // v24321 - the TVs of a row with one list between them, from left to right, as
  // the server counts them (screenMates); none for a TV of its own
  function wallOf(screen) {
    const mates = !screen.wall || !screen.design ? [] : (cloud.screens || []).filter(function (one) { return one.wall && one.wall.id === screen.wall.id && one.airport === screen.airport && one.design === screen.design && one.gate === screen.gate && one.belt === screen.belt; });
    return mates.length < 2 ? [] : mates.sort(function (a, b) { return a.wall.at - b.wall.at || (a.code < b.code ? -1 : 1); });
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
        return null;
      }
      const all = answer.data.screens || {};
      cloud.screens = Object.keys(all).map(function (code) {
        return tvLine(code, all[code] || {});
      }).sort(function (a, b) { return a.name.localeCompare(b.name, 'en', { numeric: true }); });
      return cloud.screens;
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
  // For someone who never saw this page. Two views:
  //   start    "What do you want to make?": four kinds of screen, each drawn
  //            by the renderer of the TVs, the emergency and the empty screen,
  //            and the designs there are
  //   simple   one design, one panel with plain words, one green button
  // "Put it on a TV" is one window that asks one thing at a time: the sign-in
  // (only when signed out), the words a language still lacks, which TV. Esc
  // closes what is on top, then goes one page back, as the Back buttons do.
  // Words that staff type need the languages the screen shows, and no others
  // (Render.languagesOf): a ready message fills all nine, typed ones are
  // filled in by a person, and nothing here translates.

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
    text: 'Words', box: 'Colour box', image: 'Picture', clock: 'Clock', 'flight-piece': 'Flight', logo: 'Airport logo', 'city-photo': 'City photo', 'earth-map': 'The Earth', 'checkin-steps': 'Check-in steps', sign: 'Sign'
  };
  // v24307 - THE PIECES OF A FLIGHT (studio-schema.js FLIGHT_FACTS), by the
  // names staff read; the ones with a title of their own to show or not, and
  // what is worth a word about some of them
  const PIECE_NAMES = Object.freeze({ logo: 'Airline logo', airline: 'Airline name', flight: 'Flight number', city: 'City', gate: 'Gate', belt: 'Belt', status: 'Status', time: 'Time',
    boarding: 'Boarding time', countdown: 'Minutes to boarding', weather: 'Weather there', localtime: 'Time there',
    todo: 'What to do now', steps: 'Steps of the flight', aircraft: 'Your aircraft' });
  // v24330 - the things of the header of a check-in screen by themselves
  const SIGN_NAMES = Object.freeze({ plane: 'Aeroplane', takeoff: 'Take-off', landing: 'Landing', clock: 'Clock', alarm: 'Alarm clock', ticket: 'Boarding pass', bags: 'Suitcase', people: 'Passengers', home: 'House', arrow: 'Arrow', emblem: 'Airline badge', code: 'Airport code', circle: 'Circle' });
  const HEAD_NAMES = Object.freeze({ airline: 'Airline', title: 'The word Check-in', counters: 'Counter numbers', time: 'Time', date: 'Date', sign: 'Boarding pass' });
  // the flights of the gate after the one on the screen: the list "Flights of
  // the gate" with one choice made (props.later)
  const LATER = 'Later at this gate';
  // v24331 - the steps of a flight, one by one
  const STEP_NAMES = Object.freeze({ aircraft: 'Aircraft step', boarding: 'Boarding step', closes: 'Gate closes step', departure: 'Departure step', arrival: 'Arrival step' });
  // what the editor writes where a piece stands that has nothing to show now
  const STANDS_FOR = Object.freeze(Object.assign({ 'airline-badge': SIGN_NAMES.emblem, 'airport-code': SIGN_NAMES.code, 'checkin-steps': 'Check-in steps', 'own-logo': 'Your logo', 'city-photo': 'City photo', adverts: 'Your adverts', 'adverts-off': 'No advert right now', later: LATER, 'head-airline': HEAD_NAMES.airline, 'head-counters': HEAD_NAMES.counters, 'list-page': 'Page number',
    'todo-icon': 'Sign', 'todo-title': 'What it says', 'todo-under': 'What to do', 'steps-under': 'Small words', 'steps-value': 'Time', 'steps-aircraft': STEP_NAMES.aircraft, 'steps-boarding': STEP_NAMES.boarding, 'steps-closes': STEP_NAMES.closes, 'steps-departure': STEP_NAMES.departure, 'steps-arrival': STEP_NAMES.arrival,
    'aircraft-icon': 'Picture', 'aircraft-title': 'Title', 'aircraft-under': 'Where it comes from' }, PIECE_NAMES));
  const STEP_LANDS = 'Shows where the airport says when the flight lands.';
  const PIECE_NOTES = {
    status: 'Its words and its colours follow the flight. They cannot be changed.',
    time: 'When it is late: the new time, the old one crossed out.',
    boarding: 'The same time as on the gate boards.',
    countdown: 'It counts the last 99 minutes, and goes away when boarding starts.',
    weather: 'The weather where the flight goes.',
    localtime: 'The time where the flight goes. Empty when we do not know the time zone there.',
    todo: 'Its words follow the flight: wait, board, final call, gate closed. They cannot be changed.',
    steps: 'The step the flight is at stands out. A step we do not know is left out.',
    aircraft: 'Empty when we do not know which plane it is. A plane we have no picture of shows its name alone.'
  };
  // v24331 - what is left of a part that was taken apart, by the names staff read:
  // the steps of a flight one by one, and the things of them, of What to do now, of
  // the plane and of a step of check-in
  const DESK_NAMES = Object.freeze({ stepOnline: 'Check in online', stepBags: 'Drop off your bags', stepSecurity: 'Go to security' });
  const THINGS = Object.freeze({
    todo: { icon: 'Sign', value: 'Words', title: 'What it says', under: 'What to do' },
    steps: { light: 'Light', icon: 'Sign', title: 'Name', under: 'Small words', value: 'Time' },
    aircraft: { icon: 'Picture', value: 'Name', under: 'Where it comes from' },
    desk: { icon: 'Picture', value: 'Words', under: 'Small words', line: 'Arrow' }
  });
  function isDeskPiece(module) { return module.type === 'checkin-steps' && !!Schema.pieceOnly(module.props); }
  function isArtPiece(module) { return ['icon', 'light', 'line'].indexOf(Schema.pieceOnly(module.props)) !== -1; }
  function isGateFact(module) { return module.type === 'flight-piece' && Schema.GATE_FACTS.indexOf(module.props.shows) !== -1; }
  // (one step, whole: its sign, its words and its time)
  function isStepPiece(module) { return !!Schema.stepOf(module.props) && !Schema.pieceOnly(module.props); }
  const ALWAYS_SAYS = 'Final call, gate change and cancelled always show.';
  function isBareHeader(module) { return module.type === 'airline-brand' && module.props.bare === true; }
  // a thing of the header that is a picture, and not words
  function isHeadArt(module) { return module.type === 'head-piece' && ['airline', 'sign'].indexOf(Schema.headShows(module.props)) !== -1; }
  function isLater(module) { return documentModel.family === 'gids' && module.type === 'flight-table' && module.props.later === true; }
  // the pieces that make their words as big as their box
  function isGatePiece(module) { return isGateFact(module) && !Schema.ofAPart(module.props); }
  function partName(module) { const piece = module.type === 'flight-piece' || isDeskPiece(module) ? pieceOfIt(module.props) : ''; return !piece ? wholeName(module) : module.props.shows === 'aircraft' && Schema.pieceOnly(module.props) === 'under' ? 'Aircraft, ' + piece.toLowerCase() : piece + ' of ' + wholeName(module); }
  function wholeName(module) { return isThin(module) ? 'Line' : Schema.stepOf(module.props) ? STEP_NAMES[module.props.step] : isDeskPiece(module) ? DESK_NAMES[Object.keys(DESK_NAMES).find(function (key) { return module.props[key] !== false; })] || PLAIN_NAMES[module.type] : Render.saysPageAlone(module) ? 'Page number' : module.type === 'sign' ? SIGN_NAMES[Schema.signShows(module.props)] : module.type === 'head-piece' ? HEAD_NAMES[Schema.headShows(module.props)] : isBareHeader(module) ? 'Header' : isDateAlone(module) ? 'Date' : module.type === 'logo' && Render.safePicture(module.props.src) ? 'Logo' : isOwnLogo(module) ? STANDS_FOR['own-logo'] : isLater(module) ? LATER : module.type === 'flight-piece' && module.props.shows === 'weather' && module.props.here === true ? 'Weather here' : module.type === 'flight-piece' ? PIECE_NAMES[module.props.shows] || PLAIN_NAMES[module.type] : PLAIN_NAMES[module.type] || moduleDefinition(module).label; }
  const WORD_LABELS = {
    text: 'Words', headline: 'Big words', title: 'Title', brandName: 'Airport name', ticker: 'Message', counters: 'Words for the counters', body: 'Message'
  };
  // the two lines of a check-in message: the one to write first, and a small one
  const PART_LABELS = { 'passenger-message': { title: 'Message', body: 'More words after it' }, advertisement: { body: 'Small words' } };
  const COLOURS = [['#ffffff', 'White'], ['#f9c20b', 'Yellow'], ['#8ecae6', 'Light blue'], ['#2f8df4', 'Blue'], ['#1fa65a', 'Green'], ['#d64545', 'Red'], ['#0b2545', 'Dark blue'], ['#000000', 'Black']];
  const SIGN_SIZES = { small: 4, medium: 7, large: 13 };
  const SIGN_WAYS = [['n', '↑', 'Up'], ['ne', '↗', 'Up and right'], ['e', '→', 'Right'], ['se', '↘', 'Down and right'], ['s', '↓', 'Down'], ['sw', '↙', 'Down and left'], ['w', '←', 'Left'], ['nw', '↖', 'Up and left']];
  const SIZES = [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']];
  const WORD_SIZES = { text: { small: 2, medium: 3.2, large: 5 }, 'head-piece': { small: 2, medium: 3.2, large: 5 }, clock: { small: 3.2, medium: 5, large: 8 }, 'flight-piece': { small: 2.8, medium: 4.5, large: 7.5 } };
  // how wide a piece is made at its medium size (percent of the screen), and
  // how high, in lines of its own size
  const PIECE_WIDE = { logo: 14, airline: 34, flight: 26, city: 42, gate: 16, belt: 16, status: 34, time: 34, boarding: 26, countdown: 30, weather: 34, localtime: 28 };
  const PIECE_HIGH = { city: 2.7, weather: 2.5, airline: 1.7, flight: 1.7, status: 1.7 };
  // the same for those that fill their box (percent of a wide screen)
  const GATE_BOXES = { todo: [50, 34], steps: [40, 62], aircraft: [50, 26] };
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

  function showView(next) {
    const was = view;
    choosing = null;
    closeHere();
    if (next === 'start' && was !== 'start' && onBoard()) boardEditor.leave();
    view = next;
    if (next !== 'start') { boardEditor.rest(); enterEditing(); }
    $('#easyStart').hidden = next !== 'start';
    $('#studioApp').hidden = next === 'start';
    $('#studioApp').classList.toggle('is-board', onBoard());
    if (next === 'start') { if (!leaving) { if (editing()) { leaving = true; history.back(); } else nameAddress(''); } renderStart(); window.scrollTo(0, 0); return; }
    // a design opens on its usual look, in its main language
    if (was !== next) { foldsOpen = {}; selectedModuleId = null; selectedScene = 'default'; previewLanguage = mainLanguage(); previewMoment = ''; }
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
      const old = $('[data-esc]', box), foot = $('.easy-foot', box);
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
    // (the mouse is pulling something, or draws a frame: that is let go)
    if (pointerState.mode) { pointerState.mode = null; pointerState.moduleId = null; pointerState.parts = null; renderCanvas(); renderEasyPanel(); return; }
    if (onBoard() && boardEditor.back()) return;
    if (choosing) { stopChoosing(); return; }
    if (rowNow()) { if (rowOpen.part) rowOpen.part = ''; else rowOpen = null; renderCanvas(); renderEasyPanel(); return; }
    if (selectedModuleId) { selectedModuleId = null; renderCanvas(); renderEasyPanel(); return; }
    goStart();
  }

  /* The start page ------------------------------------------------------- */

  // a design as the TVs draw it, small: the Studio's own renderer, with the
  // example flights
  // (more: what else the picture is to be drawn with)
  function pictureOf(doc, more) {
    if (Boards.isBoard(doc)) return boardEditor.pictureHtml(doc);
    const open = documentModel, moment = previewMoment;
    documentModel = doc;
    previewMoment = '';
    const two = doc.family === 'checkin' ? checkinPair(doc) : null;
    const lead = languageOf(two ? two[0] : 'en');
    try {
      return '<span class="scene-thumb' + (doc.canvas.height > doc.canvas.width ? ' is-tall' : '') + '" aria-hidden="true" style="aspect-ratio:' + doc.canvas.width + ' / ' + doc.canvas.height + ';--canvas-w:' + doc.canvas.width + '">' +
        Render.canvasHTML(doc, renderContext(Object.assign({ editing: false, selectedId: null, scene: 'default', language: two ? two[0] : 'en', languages: two || undefined, clock: clockNow(two ? two[0] : 'en'), direction: lead.direction || 'ltr' }, more))) + '</span>';
    } finally { documentModel = open; previewMoment = moment; }
  }
  // The small pictures of check-in screens, drawn again in their places when
  // the record of the airport (its colours, its languages) or its logo comes in,
  // a moment after the page does.
  let recordDrawn = '';
  // (with the logo the boards fall back on when the record does not come in)
  function recordNow() { return Render.airportLook(airportContext.iata) + '|' + Render.airportLogo({ airport: airportContext }); }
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
    $$('#easyReady [data-template]').forEach(function (card) {
      const docs = templateScreens(Templates.find(card.dataset.template));
      $$('.scene-thumb', card).forEach(function (old, index) { old.outerHTML = templatePicture(docs[index]); });
      $$('.scene-thumb', card).forEach(function (thumb) { Render.fitText(thumb); });
    });
    $$('#easyDesigns [data-picture]').forEach(function (spot) {
      const id = spot.dataset.picture;
      const entry = yourDesigns().find(function (item) { return item.id === id; });
      const doc = entry && (entry.local ? wordsToMaps(Schema.normalizeDocument(entry.local)) : copiesRead[entry.id + '|' + entry.at]);
      if (doc && doc !== 'none' && (doc.family === 'checkin' || doc.modules.some(function (module) { return module.type === 'logo'; }))) put(spot, doc);
    });
    renderTemplates();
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
    const wanted = !kind ? 'Emergency' : blank && family === 'fids' && blank !== 'list' ? 'Empty screen' : family === 'gids' && gateAsked() ? 'Gate ' + gateAsked() : kind.label;
    const name = freshName(wanted, yourDesigns().map(function (entry) { return entry.name; }));
    startFresh(kind ? startDocument(family, blank, name) : emergencyDocument(name));
    showView('simple');
  }

  // what a card of the start page makes: the board the airport has today, or
  // the Studio's own check-in screen, or an empty screen
  function startDocument(family, blank, name) {
    return !blank && Boards.FAMILIES.indexOf(family) !== -1 ? Boards.newDocument(Schema, { airport: airportContext, family: family, name: name })
      : Schema.newDocument({ airport: airportContext, family: family, blank: !!blank, fromEmpty: !!blank && Schema.hasPieces(family), name: name });
  }
  // v24307 - AN EMPTY SCREEN HAS A PURPOSE. A gate TV gives a gate screen its
  // own gate, a belt TV a belt screen its own belt (studio-player.js tvLine),
  // so the kind is asked for before there is anything on the picture; it is
  // also what the list "Add" goes by.
  const PURPOSES = [['gids', 'Gate', 'It follows the flight of its gate.'], ['list', 'Flight list', 'Departures or arrivals, for a hall.'], ['bids', 'Baggage belt', 'It follows the flight of its belt.'], ['checkin', 'Check-in', 'For the counters of one airline or all.'], ['fids', 'Anything else', 'A welcome, a message, a picture.']];
  function askPurpose() {
    easyWindow('What is it for?', '<p>It starts empty. You put on it what you want.</p><div class="easy-list">' + PURPOSES.map(function (item) {
      return '<button type="button" class="easy-choice" data-purpose="' + item[0] + '"><strong>' + item[1] + '</strong><small>' + item[2] + '</small></button>';
    }).join('') + '</div>', [['Cancel', easyClose]]);
    $$('#easyDialogBody [data-purpose]').forEach(function (button) {
      button.addEventListener('click', function () {
        const purpose = button.dataset.purpose;
        easyClose();
        if (purpose === 'list') makeNew('fids', 'list'); else makeNew(purpose, true);
      });
    });
  }

  // ── THE READY TEMPLATES (v24310) ────────────────────────────────────────
  // js/studio-templates.js says what they are: ordinary screens made of the
  // pieces of the list "Add", laid out. This makes designs of one: its words
  // for this airport, in all nine languages, and for the counters the first
  // airline that flies here. Pressed, a template is a new screen like every
  // other, kept from its first change.
  // (the names staff read: of each template, and of the looks it comes with)
  const TEMPLATE_NAMES = Object.freeze({ 'gate-set': 'Gate, 3 screens', 'gate-one': 'Gate, one screen', 'gate-board': 'Gate, as on our boards', 'flight-list': 'Flight list', 'flight-board': 'Flight list, as on our boards', baggage: 'Baggage', 'baggage-board': 'Baggage, as on our boards', 'check-in': 'Check-in' });
  const TEMPLATE_SECTIONS = Object.freeze({ cardtop: 'The top', cardgate: 'Gate', cardflight: 'Flight', cardcity: 'Destination', cardstatus: 'Status', cardboarding: 'Boarding', cardtime: 'Departure', cardmiddle: 'The middle', cardlater: 'Later at this gate', cardplane: 'Your aircraft', boardtop: 'The top', boardfoot: 'The moving line', belttop: 'The top', beltclock: 'Clock and weather', beltflight: 'The flight of this belt' });
  const TEMPLATE_LOOKS = Object.freeze({ 'gate-boarding': 'Boarding', 'gate-final': 'Final call', 'gate-closed': 'Gate closed', 'gate-none': 'No flight', 'gate-delayed': 'Late', 'gate-cancelled': 'Cancelled', 'gate-no-boarding': 'No boarding time', 'gate-last': 'Nothing later', 'belt-none': 'No flight' });
  function templateScreens(template, names) {
    const said = function (key) { return readyWords(key, airportContext.iata, window.BoardStrings, window.FIDS_SHARED_CITY); };
    const set = template.screens.length > 1 ? newId().replace('doc', 'set') : '', airline = template.family === 'checkin' ? airlinesOf(airportContext.iata)[0] || '' : '';
    return template.screens.map(function (screen, index) {
      const made = Templates.make(screen, 'wide', said, airline);
      const doc = Schema.newDocument({ airport: airportContext, family: template.family, blank: true, fromEmpty: Schema.hasPieces(template.family), id: newId(), name: names ? names[index] : TEMPLATE_NAMES[template.id] });
      Object.assign(doc.canvas, made.canvas);
      doc.modules = made.modules;
      // (where the board of the airport has a colour of its own at the top, that)
      if (cloud.boardBand) doc.modules.forEach(function (part) { if (Schema.wearsTheAirport(part.type, part.props)) { part.props.fill = cloud.boardBand; part.props.lit = true; delete part.props.fillFrom; } });
      doc.scenes = doc.scenes.concat(made.scenes.map(function (look) { return Object.assign({ label: TEMPLATE_LOOKS[look.rule.condition] }, look); }));
      if (made.sections.length) doc.sections = made.sections.map(function (one) { return { id: one.id, name: TEMPLATE_SECTIONS[one.name] }; });
      if (set) doc.set = { id: set, at: index + 1, of: template.screens.length };
      return wordsToMaps(Schema.normalizeDocument(doc));
    });
  }
  // "Gate, screen 1 of 3"; a second set is "Gate (2), screen 1 of 3"
  function templateNames(template) {
    const taken = yourDesigns().map(function (entry) { return entry.name; }), gate = template.family === 'gids' ? gateAsked() : '', most = template.screens.length;
    if (most < 2) return [freshName(gate ? 'Gate ' + gate : TEMPLATE_NAMES[template.id], taken)];
    const start = gate ? 'Gate ' + gate : TEMPLATE_NAMES[template.id].split(',')[0], used = taken.map(function (name) { return String(name || '').trim().toLowerCase(); });
    const of = function (word) { return template.screens.map(function (screen, index) { return word + ', screen ' + (index + 1) + ' of ' + most; }); };
    let names = of(start);
    for (let number = 2; names.some(function (name) { return used.indexOf(name.toLowerCase()) !== -1; }); number += 1) names = of(start + ' (' + number + ')');
    return names;
  }
  // (an airport holds so many designs, fids-proxy.js STUDIO_DOCS_PER_AIRPORT: a
  // set of screens that would pass it is not begun, or only some would be kept)
  const DESIGNS_MOST = 60;
  function makeTemplate(id) {
    const template = Templates.find(id);
    if (!template) return;
    const over = cloud.canChange ? Object.keys(cloud.docs).length + template.screens.length - DESIGNS_MOST : 0;
    if (over > 0) { toast('An airport has room for ' + DESIGNS_MOST + ' designs. Delete ' + (over === 1 ? 'one' : over) + ' first.'); return; }
    const made = templateScreens(template, templateNames(template));
    startFresh(made[0], '', made.slice(1));
    showView('simple');
  }
  // (a list is seen from its first page: any number of pages up to six)
  function templatePicture(doc) { const turns = 60 * 8000; return pictureOf(doc, { nowMs: Math.floor(Date.now() / turns) * turns }); }
  // the cards to pick from: one that is several screens shows them side by side
  function drawTemplates() {
    $('#easyReady').innerHTML = Templates.LIST.map(function (template) {
      const pictures = templateScreens(template).map(templatePicture);
      return '<button type="button" class="easy-kind' + (pictures.length > 1 ? ' easy-wide' : '') + '" data-template="' + template.id + '">' +
        (pictures.length > 1 ? '<span class="easy-side">' + pictures.join('') + '</span>' : pictures[0]) + '<strong>' + escapeHTML(TEMPLATE_NAMES[template.id]) + '</strong>' + (pictures.length > 1 ? '<span class="easy-use">Use this one</span>' : '') + '</button>';
    }).join('');
    $$('#easyReady .scene-thumb').forEach(function (thumb) { Render.fitText(thumb); });
    $$('#easyReady [data-template]').forEach(function (button) { button.addEventListener('click', function () { makeTemplate(button.dataset.template); }); });
  }

  // ── SCREENS THAT BELONG TOGETHER (v24310) ───────────────────────────────
  // The three screens of a gate are three designs, each on a TV of its own.
  // A small mark on each says so (studio-schema.js setMark), and is all there
  // is to it: one left alone is a screen like every other.
  // What there is of a set, here and at the airport, in its order.
  function membersOf(set) {
    const list = {};
    const put = function (id, mark, name, local) { const its = Schema.setMark(mark); if (its && its.id === set) list[id] = { id: id, at: its.at, name: name, local: local }; };
    Object.keys(cloud.docs).forEach(function (id) { put(id, cloud.docs[id].set, cloud.docs[id].name, null); });
    loadDocuments().forEach(function (entry) { if (entry && entry.id) put(entry.id, entry.set, entry.name, entry); });
    return Object.keys(list).map(function (id) { return list[id]; }).sort(function (a, b) { return a.at - b.at; });
  }
  function matesOf(id) {
    const entry = loadDocuments().find(function (one) { return one && one.id === id; }) || cloud.docs[id], mark = entry && Schema.setMark(entry.set);
    return mark ? membersOf(mark.id).filter(function (one) { return one.id !== id; }) : [];
  }
  // the set of the design that is open, with it; none when it stands alone
  function setNow() {
    const mark = Schema.setMark(documentModel.set);
    if (!mark) return [];
    const fresh = freshOne && freshOne.id === documentModel.id ? freshOne.others || [] : null;
    const list = (fresh ? fresh.map(function (doc) { return { id: doc.id, at: doc.set.at, name: doc.name, local: doc }; }) : membersOf(mark.id).filter(function (one) { return one.id !== documentModel.id; }))
      .concat([{ id: documentModel.id, at: mark.at, name: documentModel.name, local: documentModel }]);
    return list.length < 2 ? [] : list.sort(function (a, b) { return a.at - b.at; });
  }
  // From one to another. What was changed is kept first; the moment that is
  // looked at stays, so the three are seen in the same one.
  function openMember(id) {
    if (id === documentModel.id) return Promise.resolve(true);
    saveDraft();
    const fresh = freshOne && freshOne.id === documentModel.id ? freshOne.others || [] : [], next = fresh.find(function (doc) { return doc.id === id; });
    if (next) startFresh(next, '', fresh.filter(function (doc) { return doc !== next; }).concat([documentModel]));
    return (next ? Promise.resolve(true) : takeDesign(id)).then(function (ok) {
      if (ok && view === 'simple') { showView('simple'); if (previewMoment) lookAtMoment(previewMoment); }
      return ok;
    });
  }
  // THE SMALL PICTURES OF THE SET, over the picture. One that only the airport
  // has is read once, and drawn when it came.
  const membersAsked = {};
  function memberDoc(one) {
    if (one.local && (one.local === documentModel || !cloud.docs[one.id] || copyHereIsNewest(one.local))) return one.local === documentModel ? documentModel : wordsToMaps(Schema.normalizeDocument(one.local));
    const key = one.id + '|' + (Number(cloud.docs[one.id].updatedAt) || 0);
    if (copiesRead[key]) return copiesRead[key] === 'none' ? null : copiesRead[key];
    if (!membersAsked[key]) {
      membersAsked[key] = true;
      fetchDocument(one.id).then(function (doc) { copiesRead[key] = doc || 'none'; if (doc && view === 'simple') renderSet(); });
    }
    return null;
  }
  let setShown = '';
  function renderSet() {
    const box = $('#easySet'), list = view !== 'simple' || onBoard() ? [] : setNow();
    box.hidden = !list.length;
    const html = list.map(function (one) {
      const doc = memberDoc(one), now = one.id === documentModel.id;
      return '<button type="button" data-member="' + escapeHTML(one.id) + '" aria-pressed="' + now + '" title="' + escapeHTML(one.name || 'No name') + '">' + (doc ? pictureOf(doc) : '<span class="scene-thumb" style="aspect-ratio:16 / 9"></span>') + '<span>Screen ' + one.at + '</span></button>';
    }).join('');
    if (html === setShown) return;
    setShown = box.innerHTML = html;
    $$('.scene-thumb', box).forEach(function (thumb) { Render.fitText(thumb); });
  }

  // ── THE SHAPE OF THE TV (v24310) ────────────────────────────────────────
  // Wide, or standing on its side. A template has a good place for its parts in
  // both (Templates.turn). Turned back in this page, everything is where staff
  // had it.
  const stood = {};
  function shapeControl() {
    if (!Schema.madeFromEmpty(documentModel) || documentModel.family === 'checkin') return '';
    return '<h3>Shape of the TV</h3>' + choiceRow('shape', [['wide', 'Wide'], ['tall', 'Tall']], Templates.shapeOf(documentModel.canvas));
  }
  function turnScreen(shape) {
    const was = Templates.shapeOf(documentModel.canvas);
    if (shape === was) return;
    stood[documentModel.id + '|' + was] = Templates.places(documentModel);
    Templates.turn(documentModel, shape);
    const before = stood[documentModel.id + '|' + shape];
    if (before) Templates.putBack(documentModel, before);
  }

  // a flight list, a gate or a belt the Studio drew itself, from before the
  // designs stood on the real boards: it opens as it always did
  function olderKind(doc) {
    return !!doc && doc !== 'none' && !Boards.isBoard(doc) && !Schema.madeFromEmpty(doc) && Boards.FAMILIES.indexOf(doc.family) !== -1 && (doc.modules || []).some(function (module) { return ['text', 'image', 'clock', 'box', 'flight-piece', 'logo', 'city-photo'].indexOf(module.type) === -1; });
  }

  // every design of the airport: the ones it keeps and the ones in this browser
  function yourDesigns() {
    const list = {};
    const gone = {};
    loadDocuments().forEach(function (entry) {
      if (nothingIn(entry)) gone[entry.id] = true;
      else if (entry && entry.id) list[entry.id] = { id: entry.id, name: entry.name, family: entry.family, at: Date.parse(entry.updatedAt || '') || 0, set: Schema.setMark(entry.set), local: entry };
    });
    Object.keys(cloud.docs).forEach(function (id) {
      const saved = cloud.docs[id];
      const mine = list[id];
      if (gone[id]) return;
      if (mine && copyHereIsNewest(mine.local)) { mine.at = Math.max(mine.at, Number(saved.updatedAt) || 0); return; }
      list[id] = { id: id, name: saved.name, family: saved.family, at: Number(saved.updatedAt) || 0, set: Schema.setMark(saved.set), local: null };
    });
    // the newest first; the screens of a set stand together, the first one first
    const all = Object.keys(list).map(function (id) { return list[id]; }), newest = {};
    all.forEach(function (entry) { if (entry.set) newest[entry.set.id] = Math.max(newest[entry.set.id] || 0, entry.at); });
    const when = function (entry) { return entry.set ? newest[entry.set.id] : entry.at; };
    return all.sort(function (a, b) { return when(b) - when(a) || (a.set && b.set && a.set.id === b.set.id ? a.set.at - b.set.at : 0); });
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
    const wanted = list.filter(function (entry) { return !entry.local && !Schema.isRetired(entry.family) && !copiesRead[entry.id + '|' + entry.at]; }).slice(0, 30);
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

  // the two smaller cards under the four: the red screen, and one with nothing on it
  function drawSlimCards() {
    [['#easyEmergency', emergencyDocument('Emergency'), 'Emergency screen', 'Red. It says: follow the staff.'], ['#easyBlank', startDocument('fids', true, 'Empty screen'), 'Empty screen', 'Put on it what you want.']].forEach(function (item) {
      $(item[0]).innerHTML = pictureOf(item[1]) + '<span><strong>' + item[2] + '</strong><small>' + item[3] + '</small></span>';
    });
  }

  let kindPictures = null;
  let picturesShown = '';
  function renderStart() {
    const iata = airportContext.iata;
    $('#easyLeave').href = backAddress(location.search, iata);
    $('#easyLeave').innerHTML = '← Back<span class="easy-long"> to the ' + (new URLSearchParams(location.search).get('from') === 'settings' ? 'settings' : 'board') + '</span>';
    $('#easyWhere').textContent = 'Screens of ' + iata;
    renderAccount();
    $('#easyToday').textContent = 'Or change a board ' + iata + ' has now';
    if (!kindPictures) {
      recordDrawn = recordNow();
      drawTemplates();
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
      // a kind of screen that is gone: it can be deleted, and nothing else
      if (Schema.isRetired(entry.family)) return {
        picture: '<div class="easy-picture"><span class="scene-thumb" style="aspect-ratio:16 / 9"></span></div>',
        about: '<h3>' + escapeHTML(entry.name || 'No name') + '</h3><p class="easy-status">' + escapeHTML(status) + '</p>' +
          '<p class="easy-line easy-under">This kind of screen cannot go on a TV.</p><div class="easy-row"><button type="button" class="easy-button" data-remove="' + escapeHTML(entry.id) + '">Delete</button></div>'
      };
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
          '<button type="button" class="easy-button easy-go" data-put="' + escapeHTML(entry.id) + '">Put it on the board</button>' +
          '<span class="easy-menu-at"><button type="button" class="easy-button easy-dots" data-menu="' + escapeHTML(entry.id) + '" aria-label="More for ' + escapeHTML(entry.name || 'No name') + '" aria-haspopup="true" aria-expanded="false">⋯</button></span></div>'
      };
    });
    // Drawn again while the server answers: a card whose picture is the same
    // keeps it, and only its words are written anew. A menu that is open
    // stays open, with what it has by now.
    const menu = $('.easy-menu'), menuOf = menu ? ($('[data-menu]', menu.parentNode) || { dataset: {} }).dataset.menu : '';
    const menuFocus = menu && menu.contains(document.activeElement) ? document.activeElement.dataset.menuDo : '';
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
    $$('#easyDesigns .scene-thumb, .easy-slims .scene-thumb').forEach(function (thumb) { Render.fitText(thumb); });
    $$('#easyDesigns [data-open]').forEach(function (button) { button.onclick = function () { openDesign(button.dataset.open); }; });
    $$('#easyDesigns [data-put]').forEach(function (button) { button.addEventListener('click', function () {
      takeDesign(button.dataset.put).then(function (ok) { if (ok) putOnTv(); });
    }); });
    $$('#easyDesigns [data-send]').forEach(function (button) { button.addEventListener('click', function () { sendChange(button.dataset.send); }); });
    $$('#easyDesigns [data-remove]').forEach(function (button) { button.addEventListener('click', function () { askDelete(button.dataset.remove); }); });
    $$('#easyDesigns [data-menu]').forEach(function (button) { button.addEventListener('click', function () { openMenu(button); }); });
    const menuAgain = menuOf && $$('#easyDesigns [data-menu]').find(function (button) { return button.dataset.menu === menuOf; });
    if (menuAgain) {
      openMenu(menuAgain, true);
      const item = menuFocus && $('.easy-menu [data-menu-do="' + menuFocus + '"]');
      if (item) item.focus();
    }
    $$('#easyDesigns [data-start]').forEach(function (button) { button.addEventListener('click', function () {
      if (button.dataset.start === 'again') { cloud.loaded = false; renderStart(); refreshCloud(); } else signInDialog();
    }); });
    readCopies(list);
    renderTemplates();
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

  /* The emergency screen on every TV (v24318) ----------------------------- */

  // What the server says of it: on or off, since when, on how many TVs (null:
  // not read). A band on the start page says it for as long as it is on.
  let alarm = null;
  const alarmPick = { design: '', skip: {} };
  function alarmPath() { return '/api/emergency/' + encodeURIComponent(airportContext.iata); }
  // An answer that could not be had says nothing: what was known stands, so the
  // button that brings the TVs back never goes away while they are red. Read
  // again every half minute, as somebody else may press it (ALARM_MS).
  const ALARM_MS = 30000;
  function readAlarm() {
    return apiNow('GET', alarmPath()).then(function (answer) {
      if (answer.status !== 200 || !answer.data || JSON.stringify(answer.data) === JSON.stringify(alarm)) return;
      alarm = answer.data;
      renderAlarm();
    });
  }
  function tvCount(count) { return count === 1 ? '1 TV' : count + ' TVs'; }
  // at the clock of the airport, wherever whoever looks is
  function alarmSince(at) {
    // (airportContext has no zone of its own but for Moncton)
    const Flight = window.OrionStudioFlight, zone = Flight && Flight.zoneOf && Flight.zoneOf(airportContext.iata) || airportContext.timezone, day = function (ms) { return window.BoardStrings.date(new Date(ms), 'en', { month: 'long', day: 'numeric' }, zone); };
    return window.BoardStrings.time(new Date(at), 'en', zone) + (day(at) === day(Date.now()) ? '' : ' on ' + day(at));
  }
  function renderAlarm() {
    const on = !!(cloud.signedIn && alarm && alarm.on), band = $('#easyAlarmOn');
    band.hidden = !on;
    $('#easyAlarm').hidden = on;
    if (!on) return;
    band.innerHTML = '<span>The emergency screen is on ' + tvCount(alarm.tvs) + ' of ' + escapeHTML(airportContext.iata) + ' since ' + escapeHTML(alarmSince(alarm.at)) + '.</span>' +
      (cloud.canChange || cloud.failed ? '<button type="button" class="easy-button" id="easyAlarmOff">Bring the TVs back</button>' : '');
    if (cloud.canChange || cloud.failed) $('#easyAlarmOff').addEventListener('click', function () { alarmOffWindow(''); });
  }
  // the screens it can be: the ready red one, and those of the airport that
  // were on a TV and are drawn the same on every kind of TV (handlePutEmergency)
  function alarmDesigns() {
    return Object.keys(cloud.docs).map(function (id) { return cloud.docs[id]; }).filter(function (entry) { return entry.family === 'fids' && entry.published && !entry.base; });
  }
  // Whoever it is may change the TVs; else the window that says why not, and
  // goes on (again) once they are signed in.
  function mayOnTvs(title, lead, again) {
    if (Sign && Sign.token && !cloud.loaded) {
      // signed in, and the server has not said yet what whoever it is may do
      easyWindow(title, '<p class="easy-line">One moment…</p>', [['Cancel', easyClose]]);
      refreshCloud().then(function () { if ($('#easyDialog').open) again(); });
      return false;
    }
    if (!cloud.signedIn) { signInWindow(cloud.ended ? 'Your sign-in has ended' : 'Sign in first', lead, again); return false; }
    // (the designs could not be read: the server says at the press who may)
    if (cloud.canChange || cloud.failed) return true;
    easyWindow('You cannot do this', '<p>Only an Admin or a Manager of ' + escapeHTML(airportContext.iata) + ' can.</p>', [['Close', easyClose, 'go']]);
    return false;
  }
  function openAlarm() {
    if (!mayOnTvs(ALARM_TITLE, 'Then the emergency screen can go on the TVs.', openAlarm)) return;
    alarmPick.design = ''; alarmPick.skip = {};
    alarmWindow('');
    // the TVs as they are now, while the window is open
    loadScreensList().then(function () { if ($('#easyDialog').open && $('#easyDialog').dataset.title === ALARM_TITLE && !$('#easyDialog').dataset.busy) alarmWindow(''); });
  }
  const ALARM_TITLE = 'Put the emergency screen on the TVs?';
  function alarmWindow(error) {
    const iata = escapeHTML(airportContext.iata), all = screensHere(), designs = alarmDesigns();
    const tvs = (all || []).filter(function (screen) { return !alarmPick.skip[screen.code]; }), none = !!all && !tvs.length;
    const opened = $$('#easyDialogBody details').map(function (fold) { return fold.open; });
    const red = Render.emergencyDocument(airportContext, [], false);
    const row = function (kind, value, name, pressed, small) {
      return '<button type="button" class="easy-choice" data-' + kind + '="' + escapeHTML(value) + '" aria-pressed="' + pressed + '"><strong>' + escapeHTML(name) + '</strong>' + (small ? '<small>' + escapeHTML(small) + '</small>' : '') + '</button>';
    };
    easyWindow(ALARM_TITLE, '<div class="easy-alarm-picture" id="easyAlarmPicture">' + pictureOf(red) + '</div>' +
      '<p>' + (all && !all.length ? iata + ' has no TV on its list yet.' : none ? 'Every TV is left out.' : 'It goes on ' + (!all ? 'the TVs' : tvs.length < all.length ? tvCount(tvs.length) : all.length === 1 ? 'the TV' : 'all ' + all.length + ' TVs') + ' of ' + iata + ' within half a minute.') + '</p>' +
      '<p class="easy-line">It stays until you bring the TVs back to what they showed.</p>' +
      (all && all.length > 1 ? '<details class="easy-others"><summary>Leave some TVs out</summary><div class="easy-list">' + all.map(function (screen) { return row('alarm-tv', screen.code, screen.name, !alarmPick.skip[screen.code], alarmPick.skip[screen.code] ? 'Left out' : ''); }).join('') + '</div></details>' : '') +
      (designs.length ? '<details class="easy-others"><summary>Show another screen</summary><div class="easy-list">' + row('alarm-design', '', 'The red screen', !alarmPick.design, 'Follow staff instructions') +
        designs.map(function (entry) { return row('alarm-design', entry.id, entry.name || 'No name', alarmPick.design === entry.id, 'One of yours'); }).join('') + '</div></details>' : '') + errorLine(error),
    [['Cancel', easyClose], [all ? 'Put it on ' + tvCount(tvs.length) : 'Put it on the TVs', function () { alarmSend(true); }, 'bad', none]]);
    $$('#easyDialogBody details').forEach(function (fold, index) { fold.open = !!opened[index]; });
    Render.fitText($('#easyAlarmPicture'));
    if (alarmPick.design) alarmPicture(alarmPick.design);
    $$('#easyDialogBody [data-alarm-tv]').forEach(function (button) { button.addEventListener('click', function () {
      const code = button.dataset.alarmTv;
      if (alarmPick.skip[code]) delete alarmPick.skip[code]; else alarmPick.skip[code] = true;
      alarmAgain('alarm-tv', code);
    }); });
    $$('#easyDialogBody [data-alarm-design]').forEach(function (button) { button.addEventListener('click', function () { alarmPick.design = button.dataset.alarmDesign; alarmAgain('alarm-design', alarmPick.design); }); });
  }
  // drawn again, where it was, with the same button in hand
  function alarmAgain(kind, value) {
    const body = $('#easyDialogBody'), at = body.scrollTop;
    alarmWindow('');
    body.scrollTop = at;
    const same = $('#easyDialogBody [data-' + kind + '="' + value + '"]');
    if (same) same.focus({ preventScroll: true });
  }
  // the picture of one of theirs is what the TVs would play: what was sent last
  function alarmPicture(id) {
    api('GET', '/api/studio/live/' + encodeURIComponent(airportContext.iata) + '/' + encodeURIComponent(id)).then(function (answer) {
      const spot = $('#easyAlarmPicture');
      if (!spot || alarmPick.design !== id || answer.status !== 200 || !answer.data.document) return;
      spot.innerHTML = pictureOf(wordsToMaps(Schema.normalizeDocument(answer.data.document)));
      Render.fitText(spot);
    });
  }
  function alarmSend(on) {
    easyBusy(on ? 'Telling the TVs…' : 'Bringing them back…');
    apiNow('PUT', alarmPath(), on ? { on: true, design: alarmPick.design, skip: Object.keys(alarmPick.skip) } : { on: false }).then(function (answer) {
      if (answer.status === 401) {
        // the sign-in of yesterday: sign in, and be asked again
        refreshCloud().then(function () {
          const again = function () { if (!on) alarmOffWindow(''); else if (cloud.canChange) alarmWindow(''); else openAlarm(); };
          if (cloud.signedIn) again(); else signInWindow('Your sign-in has ended', 'Sign in again to go on.', again);
        });
        return;
      }
      if (answer.status !== 200) {
        const why = plainRefusal(answer, on ? 'The TVs did not change' : 'The TVs did not go back');
        if (on) alarmWindow(why); else alarmOffWindow(why);
        // (a part of it may have gone through: say what the server has)
        readAlarm();
        return;
      }
      alarm = answer.data;
      renderAlarm();
      easyWindow('Done', '<p>' + (on ? 'The TVs change within half a minute.' : 'The TVs go back within half a minute.') + '</p>', [['Close', easyClose, 'go']]);
    });
  }
  function alarmOffWindow(error) {
    easyWindow('Bring the TVs back?', '<p>The emergency screen goes off. Each TV goes back to what it showed.</p>' + errorLine(error), [['Not yet', easyClose], ['Bring them back', function () { alarmSend(false); }, 'go']]);
  }

  /* The hours of the TVs (v24319) ------------------------------------------ */

  // When the picture of a TV is on, at the time of the airport; black outside
  // it, never while it has a flight to show (js/screen-hours.js). One window
  // for all the TVs: which ones, and their hours, sent in one piece. What is in
  // it stays as it was typed (touched); before that it has the hours of the TV
  // picked, whole, also where a TV has more of them than the window can show.
  const HOURS_TITLE = 'When are the TVs on?';
  let hoursPick = null;
  function hoursSay(hours) {
    return hours.length ? 'On ' + hours.map(function (one) { return lookHours({ from: one.start, to: one.end }) + (one.days ? ', ' + adDays(one.days) : ''); }).join('; ') : 'Always on';
  }
  // what it does now: TVs side by side stay on while their hours are different
  // (handleGetScreen), so that no part of a list is black
  function hoursNow(tv) {
    return wallOf(tv).some(function (one) { return JSON.stringify(one.hours) !== JSON.stringify(tv.hours); }) ? 'Always on: the TVs beside it have other hours' : hoursSay(tv.hours);
  }
  function openHours() {
    if (!mayOnTvs(HOURS_TITLE, 'Then you can set the hours of the TVs.', openHours)) return;
    easyWindow(HOURS_TITLE, '<p class="easy-line">One moment…</p>', [['Cancel', easyClose]]);
    loadScreensList().then(function () {
      if (!$('#easyDialog').open || $('#easyDialog').dataset.title !== HOURS_TITLE) return;
      const all = screensHere();
      if (!all) { hoursNoAnswer(openHours); return; }
      if (!all.length) { easyWindow(HOURS_TITLE, '<p>' + escapeHTML(airportContext.iata) + ' has no TV on its list yet.</p>', [['Close', easyClose, 'go']]); return; }
      // all of them where they have the same hours; else whoever looks picks
      const same = all.every(function (tv) { return JSON.stringify(tv.hours) === JSON.stringify(all[0].hours); });
      hoursPick = Object.assign({ tvs: same ? all.map(function (tv) { return tv.code; }) : [] }, hoursOf(same ? all[0].hours : []));
      hoursWindow('');
    });
  }
  // no list: the sign-in of yesterday, or the server is not there
  function hoursNoAnswer(again) {
    refreshCloud().then(function () {
      if (!cloud.signedIn) signInWindow('Your sign-in has ended', 'Sign in again to go on.', again);
      else easyWindow('The server did not answer', '<p>Check the internet, then try again.</p>', [['Close', easyClose], ['Try again', again, 'go']]);
    });
  }
  // the window again with what was typed in it, over the list as it is now: a
  // TV that left the list is not picked any more
  function hoursAgain(error) {
    if (!cloud.canChange && !cloud.failed) { openHours(); return; }
    loadScreensList().then(function () {
      const all = screensHere();
      if (!all) { hoursNoAnswer(function () { hoursAgain(error); }); return; }
      hoursPick.tvs = hoursPick.tvs.filter(function (code) { return all.some(function (tv) { return tv.code === code; }); });
      hoursWindow(error);
    });
  }
  // the hours of a TV as the window has them
  function hoursOf(hours) {
    const one = hours[0];
    return { whole: hours, touched: false, some: !!one, start: one ? one.start : '05:00', end: one ? one.end : '01:00', days: one && one.days ? one.days.slice() : [1, 2, 3, 4, 5, 6, 7] };
  }
  function hoursWindow(error) {
    const all = screensHere() || [], choice = function (value, name) { return '<button type="button" data-hours-some="' + value + '">' + name + '</button>'; };
    const field = function (name, label) { return '<label class="easy-field"><span>' + label + '</span><input type="time" data-hours-time="' + name + '" value="' + hoursPick[name] + '"></label>'; };
    hoursPick.seen = {};
    all.forEach(function (tv) { hoursPick.seen[tv.code] = JSON.stringify(tv.hours); });
    easyWindow(HOURS_TITLE, '<div class="easy-list easy-tvs" role="group" aria-label="TVs">' + all.map(function (tv) {
      return '<button type="button" class="easy-choice" data-hours-tv="' + escapeHTML(tv.code) + '"><strong>' + escapeHTML(tv.name) + '</strong><small>' + escapeHTML(hoursNow(tv)) + '</small></button>';
    }).join('') + '</div><div class="easy-choices" role="group" aria-label="When">' + choice('', 'Always on') + choice('yes', 'Only some hours') + '</div>' +
      '<div class="easy-hours" id="easyHoursSome"><div class="easy-two">' + field('start', 'On from') + field('end', 'Until') + '</div>' +
      '<div class="easy-choices easy-days" role="group" aria-label="Days">' + AD_DAYS.map(function (name, index) { return '<button type="button" data-hours-day="' + (index + 1) + '">' + name + '</button>'; }).join('') + '</div>' +
      '<p class="easy-line easy-under">Otherwise the picture is black, with a small clock. A TV stays on while it has a flight to show.</p></div>' +
      (all.some(function (tv) { return wallOf(tv).length; }) ? '<p class="easy-line easy-under">TVs side by side are set together.</p>' : '') +
      '<p class="easy-line easy-under" id="easyHoursMore">They have more hours than this window shows. A change replaces them all.</p>' + errorLine(error),
    [['Cancel', easyClose], ['Save', hoursSend, 'go']]);
    const press = function (kind, act) { $$('#easyDialogBody [data-hours-' + kind + ']').forEach(function (button) { button.addEventListener('click', function () { act(button.getAttribute('data-hours-' + kind)); hoursShown(); }); }); };
    const turn = function (list, value) { const at = list.indexOf(value); if (at === -1) list.push(value); else list.splice(at, 1); };
    press('tv', function (code) {
      // (v24321: TVs with one list between them are on together, so they are picked together)
      const row = wallOf(all.find(function (tv) { return tv.code === code; })).map(function (tv) { return tv.code; }), on = hoursPick.tvs.indexOf(code) === -1;
      (row.length ? row : [code]).forEach(function (one) { if ((hoursPick.tvs.indexOf(one) === -1) === on) turn(hoursPick.tvs, one); });
      // what is picked brings the hours it has, until somebody changes them here
      // (a row whose TVs have different hours, those of the TV that was pressed)
      const left = all.filter(function (tv) { return hoursPick.tvs.indexOf(tv.code) !== -1; }), mixed = left.some(function (tv) { return JSON.stringify(tv.hours) !== JSON.stringify(left[0].hours); });
      const from = !mixed ? left[0] : on && left.length === row.length ? left.find(function (tv) { return tv.code === code; }) : null;
      if (hoursPick.touched || !from) return;
      Object.assign(hoursPick, hoursOf(from.hours));
      $$('#easyDialogBody [data-hours-time]').forEach(function (input) { input.value = hoursPick[input.dataset.hoursTime]; });
    });
    press('some', function (value) { hoursPick.touched = true; hoursPick.some = !!value; });
    press('day', function (day) { hoursPick.touched = true; turn(hoursPick.days, Number(day)); });
    $$('#easyDialogBody [data-hours-time]').forEach(function (input) { input.addEventListener('input', function () { hoursPick.touched = true; hoursPick[input.dataset.hoursTime] = input.value; hoursShown(); }); });
    hoursShown();
  }
  // what is pressed, and what the green button says: nothing is drawn again
  // under a hand that types a time
  function hoursShown() {
    const pick = hoursPick, pressed = function (kind, is) { $$('#easyDialogBody [data-hours-' + kind + ']').forEach(function (button) { button.setAttribute('aria-pressed', String(is(button.getAttribute('data-hours-' + kind)))); }); };
    pressed('tv', function (code) { return pick.tvs.indexOf(code) !== -1; });
    pressed('some', function (value) { return !!value === pick.some; });
    pressed('day', function (day) { return pick.days.indexOf(Number(day)) !== -1; });
    $('#easyHoursSome').hidden = !pick.some;
    $('#easyHoursMore').hidden = pick.touched || pick.whole.length < 2;
    const go = $('#easyDialogBody .easy-foot .easy-go');
    go.textContent = pick.tvs.length ? 'Save for ' + tvCount(pick.tvs.length) : 'Pick a TV first';
    go.disabled = !pick.tvs.length;
  }
  function hoursSend() {
    const pick = hoursPick, days = pick.days.slice().sort(), one = Object.assign({ start: pick.start, end: pick.end }, days.length < 7 ? { days: days } : {});
    const wrong = !pick.touched || !pick.some ? '' : !pick.start || !pick.end ? 'Type both times.' : pick.start === pick.end ? 'The two times are the same.' : !days.length ? 'Pick at least one day.' : '';
    if (wrong) { hoursWindow(wrong); return; }
    const hours = !pick.touched ? pick.whole : pick.some ? [one] : [], again = function () { hoursAgain(''); };
    easyBusy('Saving…');
    // (what somebody else saved while this window was open is not undone unseen)
    loadScreensList().then(function () {
      const all = screensHere();
      if (!all) { hoursNoAnswer(again); return; }
      const now = pick.tvs.map(function (code) { return all.find(function (tv) { return tv.code === code; }); });
      if (now.indexOf(undefined) !== -1) { hoursAgain('A TV was taken off the list. Look again, then save.'); return; }
      if (now.some(function (tv) { return JSON.stringify(tv.hours) !== pick.seen[tv.code]; })) { hoursWindow('Somebody else just changed these hours. Look again, then save.'); return; }
      const screens = {};
      pick.tvs.forEach(function (code) { screens[code] = hours.length ? hours : null; });
      apiNow('PUT', '/api/screen-hours/' + encodeURIComponent(airportContext.iata), { screens: screens }).then(function (answer) {
        if (answer.status === 401) { hoursNoAnswer(again); return; }
        if (answer.status !== 200) { hoursAgain(plainRefusal(answer, 'The hours were not saved')); return; }
        all.forEach(function (tv) { if (answer.data.hours[tv.code]) tv.hours = Hours.clean(answer.data.hours[tv.code]); });
        const told = hours.length ? hoursSay(hours) : tvCount(pick.tvs.length) + ' always on';
        easyWindow('Saved', '<p>' + told + '. The TVs follow within a minute.</p>', [['Close', easyClose, 'go']]);
      });
    });
  }

  // the design picked becomes the one that is open: the newest copy of it
  function takeDesign(id) {
    const asked = yourDesigns().find(function (entry) { return entry.id === id; });
    if (asked && Schema.isRetired(asked.family)) { toast('This kind of screen is gone. It can only be deleted.'); return Promise.resolve(false); }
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
    return takeDesign(id).then(function (ok) { if (ok) showView('simple'); return ok; });
  }

  function closeMenu() {
    const menu = $('.easy-menu');
    if (!menu) return false;
    const button = $('[data-menu]', menu.parentNode);
    menu.remove();
    if (button) { button.setAttribute('aria-expanded', 'false'); button.focus(); }
    return true;
  }

  // again: drawn anew over the cards, where the focus is
  function openMenu(button, again) {
    const id = button.dataset.menu;
    const wasOpen = !again && button.getAttribute('aria-expanded') === 'true';
    closeMenu();
    if (wasOpen) return;
    const menu = document.createElement('div');
    menu.className = 'easy-menu';
    const on = cloud.canChange ? tvsWith(id) : [];
    const sent = cloud.canChange && cloud.docs[id] && cloud.docs[id].published;
    menu.innerHTML = (on.length ? '<button type="button" data-menu-do="off">Take it off ' + (on.length === 1 ? escapeHTML(on[0].name) : 'a TV') + '</button>' : '') +
      '<button type="button" data-menu-do="copy">Copy</button>' + (sent ? '<button type="button" data-menu-do="versions">Earlier versions</button>' : '') + '<button type="button" data-menu-do="delete">Delete</button>';
    button.parentNode.appendChild(menu);
    button.setAttribute('aria-expanded', 'true');
    if (on.length) $('[data-menu-do="off"]', menu).addEventListener('click', function () { closeMenu(); if (on.length === 1) askOff(on[0]); else offWhich(id); });
    $('[data-menu-do="copy"]', menu).addEventListener('click', function () { closeMenu(); copyDesign(id); });
    if (sent) $('[data-menu-do="versions"]', menu).addEventListener('click', function () { closeMenu(); versionsWindow(id); });
    $('[data-menu-do="delete"]', menu).addEventListener('click', function () { closeMenu(); askDelete(id); });
    if (!again) $('button', menu).focus();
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
  // v24284 — the copy the TVs play of a published design, read before a window
  // says whether the design differs from it (the window of the TVs, Earlier
  // versions); at once when it was read before. Kept in this page alone, so
  // a page opened again reads it again.
  function liveRead(id, live) {
    if (!live) return Promise.resolve();
    copyOf('live', id, live.version);
    return Promise.resolve((copiesKept['live|' + id] || {}).read);
  }
  // (what is kept together is for whoever moves the parts: a TV draws the same)
  function asDrawn(doc) {
    const drawn = wordsToMaps(Schema.normalizeDocument(JSON.parse(JSON.stringify(doc))));
    delete drawn.sections; delete drawn.set; Schema.turnReading(drawn, 'ltr'); Schema.asUsual(drawn);
    drawn.modules.forEach(function (module) { delete module.section; });
    return JSON.stringify(Object.assign(drawn, { updatedAt: '', status: '', name: '' }));
  }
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

  // EARLIER VERSIONS: each time a design was sent to the TVs, the newest first
  // (the server keeps the last ones). Going back to one is asked once, with the
  // TVs that change; the design then goes on from that version too.
  function versionsWindow(id) {
    const iata = airportContext.iata;
    const read = function () {
      easyWindow('Earlier versions', '<p>One moment…</p>', [['Close', easyClose]]);
      Promise.all([api('GET', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(id)), loadScreensList()]).then(function (answers) {
        // and the copy on the TVs: going back says whether a change is lost
        return liveRead(id, answers[0].status === 200 && answers[0].data.published).then(function () { return answers[0]; });
      }).then(function (answer) {
        if ($('#easyDialog').open && $('#easyDialog').dataset.title === 'Earlier versions') draw(answer);
      });
    };
    const draw = function (answer) {
      if (answer.status !== 200) { easyWindow('Earlier versions', errorLine(plainRefusal(answer, 'They could not be read')), [['Close', easyClose], ['Try again', read, 'go']]); return; }
      const list = (Array.isArray(answer.data.versions) ? answer.data.versions : []).slice().sort(function (a, b) { return b.version - a.version; });
      const now = answer.data.published && answer.data.published.version, on = tvsWith(id).length, site = onWebsite(id);
      // a design of the real board can be sent to the website as well
      const where = answer.data.document && Boards.isBoard(answer.data.document) ? 'the TVs or the website' : 'the TVs';
      // two sent in the same minute (a fix right after a mistake) say their
      // seconds; in the same second, the older is the one before
      const minute = function (item) { return whenSent(item.publishedAt); };
      const named = function (item) {
        if (!list.some(function (other) { return other !== item && minute(other) === minute(item); })) return minute(item);
        const exact = whenSent(item.publishedAt, true);
        const twins = list.filter(function (other) { return whenSent(other.publishedAt, true) === exact; });
        return twins.indexOf(item) > 0 ? exact + ', the one before' : exact;
      };
      easyWindow('Earlier versions', (list.length < 2 ? '<p>There is only one so far. Sending it to ' + where + ' adds one.</p>' : '<p>Each time it was sent to ' + where + '.</p>') + '<ul class="easy-looks">' + list.map(function (item) {
        const current = item.version === now;
        return '<li' + (current ? ' class="is-picked"' : '') + '><strong>' + escapeHTML(named(item)) + '</strong>' +
          (current ? '<small>' + (on && site ? 'On the TVs and the website now' : on ? 'On the TVs now' : site ? 'On the website now' : 'The last one sent') + '</small>' : '<button type="button" class="easy-link" data-version="' + item.version + '">Go back to this one</button>') + '</li>';
      }).join('') + '</ul>', [['Close', easyClose, 'go']]);
      $$('#easyDialogBody [data-version]').forEach(function (button) {
        button.addEventListener('click', function () {
          const item = list.find(function (entry) { return entry.version === Number(button.dataset.version); });
          askGoBack(id, item, named(item), answer, function () { draw(answer); });
        });
      });
    };
    read();
  }
  function whenSent(at, seconds) {
    const day = new Date(at), today = new Date(), yesterday = new Date(today.getTime() - 86400000);
    // 3:36pm, as the boards write it (3:36:08pm with its seconds)
    const time = day.toLocaleTimeString('en-US', seconds ? { hour: 'numeric', minute: '2-digit', second: '2-digit' } : { hour: 'numeric', minute: '2-digit' }).replace(/\s+/g, '').toLowerCase();
    const name = day.toDateString() === today.toDateString() ? 'Today' : day.toDateString() === yesterday.toDateString() ? 'Yesterday'
      : day.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: day.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
    return name + ', ' + time;
  }
  // Departures hall, Gate 4 and the YQM board on the website
  function namesOf(names) {
    return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }
  // WHAT CHANGES WITH A DESIGN when it is sent again: the TVs that show it,
  // and the board of the airport on the website when it is that (v24283)
  function changesWith(id) {
    const names = tvsWith(id).map(function (screen) { return screen.name; });
    if (onWebsite(id)) names.push(names.length ? siteName().replace(/^The /, 'the ') : siteName());
    return names;
  }
  // with the website board, every TV of the airport without a design of its own
  function alsoLine(id) { return onWebsite(id) ? '<p class="easy-line">So does every TV of ' + escapeHTML(airportContext.iata) + ' without its own design.</p>' : ''; }
  // answer: the design as the server gave it to the list (its saved copy, the
  // version on the TVs, when it was last saved); the copy on the TVs was read
  // with it (liveRead)
  function askGoBack(id, item, label, answer, back) {
    const on = changesWith(id);
    // changes kept for the airport that no TV has yet are not kept: said when
    // it was saved after it was sent, and differs from what was sent, or that
    // copy could not be read
    const live = answer.data.published, saved = answer.data.document;
    const since = !!live && !!saved && Number(answer.data.updatedAt) > Number(live.publishedAt);
    const then = since ? copyOf('live', id, live.version) : null;
    const lost = since && (!then || asDrawn(saved) !== asDrawn(then));
    const when = escapeHTML(label.replace(/^(Today|Yesterday)/, function (day) { return day.toLowerCase(); }));
    const tvs = escapeHTML(namesOf(on)), one = on.length === 1;
    const next = on.length ? tvs + (one ? ' changes' : ' change') + ' within about a minute.' : 'No TV shows it now.';
    const after = on.length ? tvs + (one ? ' shows' : ' show') + ' it within about a minute.' : 'Your design is that version again.';
    const draw = function (error) {
      easyWindow('Go back to this one?', '<p>This is the one of ' + when + '. ' + next + '</p>' + alsoLine(id) +
        (lost ? '<p>What you changed and did not send is lost.</p>' : '') + errorLine(error),
        [['Back', back], ['Go back to this one', function () {
          easyBusy('One moment…');
          goBackTo(id, item.version).then(function (problem) {
            if (problem) { draw(problem); return; }
            easyWindow('Done', '<p class="easy-done">' + after + '</p>' + alsoLine(id), [['Close', easyClose, 'go']]);
          });
        }, 'go']]);
    };
    draw('');
  }
  // the problem in one sentence, or ''
  function goBackTo(id, version) {
    return api('POST', '/api/studio/designs/' + encodeURIComponent(airportContext.iata) + '/' + encodeURIComponent(id) + '/rollback', { version: version }).then(function (answer) {
      if (answer.status !== 200 || !answer.data.document) return plainRefusal(answer, 'Nothing was changed');
      const at = Number(answer.data.updatedAt) || Date.now();
      const doc = wordsToMaps(Schema.normalizeDocument(answer.data.document));
      cloud.docs[id] = Object.assign({}, cloud.docs[id], { name: doc.name, published: { version: answer.data.version, publishedAt: at }, updatedAt: at });
      delete cloud.refused[id];
      keepCopy('designs', id, at, answer.data.document);
      keepCopy('live', id, answer.data.version, answer.data.document);
      if (documentModel.id === id) {
        // a save that waits its moment would put back what was just left
        clearTimeout(cloudTimer); cloudTimer = null;
        adoptDocument(doc);
      } else writeDocuments(loadDocuments().map(function (entry) { return entry && entry.id === id ? doc : entry; }));
      markSynced(doc, at);
      publishLocalCopy(doc, answer.data.version);
      if (view === 'start') renderStart();
      return '';
    });
  }

  function copyDesign(id) {
    const names = yourDesigns().map(function (entry) { return entry.name; });
    const here = loadDocuments().find(function (entry) { return entry && entry.id === id; });
    return (here && copyHereIsNewest(here) ? Promise.resolve(wordsToMaps(Schema.normalizeDocument(here))) : fetchDocument(id)).then(function (entry) {
      if (!entry) return;
      const copy = Schema.normalizeDocument(JSON.parse(JSON.stringify(entry)));
      copy.id = newId();
      delete copy.set;   // a copy is a screen of its own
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
    const on = tvsWith(id), site = onWebsite(id), mates = matesOf(id).length;
    const saved = !!cloud.docs[id];
    if (saved && !cloud.canChange) {
      easyWindow('You cannot delete this one', '<p>Only an Admin or a Manager of ' + escapeHTML(airportContext.iata) + ' can.</p>', [['Close', easyClose, 'go']]);
      return;
    }
    const goesBack = (site ? escapeHTML(siteName()) + ' shows it now. It goes back to its usual look. ' : '') +
      on.map(function (screen) { return escapeHTML(screen.name + ' shows it now and goes back to ' + normalWords(screen)) + '. '; }).join('');
    const draw = function (error) {
      easyWindow('Delete “' + (entry.name || 'No name') + '”?', '<p>' + goesBack + 'The design is gone for good.</p>' + (mates ? '<p class="easy-line">The other ' + (mates === 1 ? 'screen stays.' : mates + ' screens stay.') + '</p>' : '') + errorLine(error),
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
    const iata = airportContext.iata, saved = cloud.docs[id], mates = byItself ? [] : matesOf(id);
    const gone = saved ? api('DELETE', '/api/studio/designs/' + encodeURIComponent(iata) + '/' + encodeURIComponent(id) + (byItself ? '?as=' + encodeURIComponent(saved.updatedAt) : '')) : Promise.resolve({ status: 200, data: {} });
    return gone.then(function (answer) {
      if (byItself && answer.status === 409 && answer.data.doc) { cloud.docs[id] = answer.data.doc; if (view === 'start') renderStart(); }
      if (answer.status !== 200 && answer.status !== 404) return plainRefusal(answer, 'It was not deleted');
      delete cloud.docs[id];
      delete createdHere[id];
      delete cloud.refused[id];
      // (the others of its set stay, also one in which nothing was changed)
      mates.forEach(function (mate) { rememberMade(mate.id, ''); });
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
        documentModel = Schema.newDocument({ airport: airportContext, blank: true, name: 'Empty screen' });
        historyUndo = []; historyRedo = []; historySnapshot = documentSnapshot(); updateHistoryButtons();
      }
      return '';
    });
  }

  // The designs only in this browser, kept for the airport without a
  // question. A design this browser once sent and the airport no longer has
  // was deleted there: it stays here and is not brought back.
  function saveLocalQuietly() {
    if (!cloud.canChange) return Promise.resolve(0);
    const sent = syncedTimes(documentModel.airport);
    const waiting = loadDocuments().filter(function (entry) { return entry && entry.id && !cloud.docs[entry.id] && !sent[entry.id] && !Schema.isRetired(entry.family) && !nothingIn(entry); })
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
    const map = {}, english = String(strings.bs(key, 'en') || '');
    // (v24335: in words that are not in capitals the city is not either)
    const quiet = /\{CITY\}/.test(english) && english.replace('{CITY}', '') !== english.replace('{CITY}', '').toUpperCase();
    const whole = NINE.every(function (lang) {
      const city = lang === 'fr' && CITY_IN_FRENCH[iata] || cities && cities[iata] || '';
      const words = strings.bs(key, lang);
      if (!words || /\{CITY\}/.test(words) && !city) return false;
      map[lang] = strings.fill(words, { CITY: quiet ? StudioData.asName(city) : city }, true);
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
  // v24317 - which flights the lists of a flight list screen show
  function listSides() {
    const sides = documentModel.family !== 'fids' ? [] : placed().filter(function (part) { return part.type === 'flight-table' && part.enabled !== false; }).map(function (part) { return Schema.flightSide('fids', part.props); });
    return sides.filter(function (side, index) { return sides.indexOf(side) === index; });
  }
  function setDirection(module, value) {
    const before = listSides().join();
    commitProp(module, 'direction', value);
    // (an Earth that showed the flights of the list turns with it)
    if (listSides().join() === value) placed().forEach(function (part) {
      if (part.type === 'earth-map' && Schema.flightSide('fids', part.props) === before) commitChoice(moduleById(part.id), 'direction', value, 'departures');
    });
    // (v24331: the titles of its columns that were taken apart say so too)
    [['colTo', 'colFrom'], ['gateWord', 'colBelt']].forEach(function (pair) {
      const now = Render.wordsIn(pair[value === 'arrivals' ? 1 : 0]), old = Render.wordsIn(pair[value === 'arrivals' ? 0 : 1]);
      documentModel.modules.forEach(function (other) {
        const text = other.type === 'text' && madeWith(module, other) && (effectiveModuleById(other.id) || other).props.text;
        if (text && typeof text === 'object' && NINE.every(function (code) { return text[code] === old[code]; })) commitProp(other, 'text', now);
      });
    });
    const same = documentModel.modules.every(function (other) { return other.type !== 'flight-table' || other.enabled === false || (other.props.direction === 'arrivals' ? 'arrivals' : 'departures') === value; });
    // v24310 - the title of a template is a part with the word of the boards
    // itself: still that word, it says what the list shows
    if (same) {
      const word = function (key) { return readyWords(key, airportContext.iata, window.BoardStrings, {}); }, now = word(value === 'arrivals' ? 'appArr' : 'appDep'), old = word(value === 'arrivals' ? 'appDep' : 'appArr');
      documentModel.modules.forEach(function (other) {
        const text = other.type === 'text' && other.props.text;
        if (now && old && text && typeof text === 'object' && NINE.every(function (code) { return text[code] === old[code]; })) other.props.text = now;
        // (and the aeroplane beside it lands)
        if (other.type === 'sign' && Schema.signShows(other.props) === (value === 'arrivals' ? 'takeoff' : 'landing')) other.props.shows = value === 'arrivals' ? 'landing' : 'takeoff';
      });
    }
    const bar = documentModel.modules.find(function (other) { return other.type === 'airport-header'; });
    if (!same || !bar || bar.props.title && !isReady(bar.props.title)) return;
    if (value === 'arrivals') bar.props.title = readyWords('appArr', airportContext.iata, window.BoardStrings, {}); else delete bar.props.title;
  }

  // WHAT A TV FILLS IN BY ITSELF, and only what it has for that kind of
  // screen: the next departure (a check-in screen has its own flights, and the
  // next one of the airport is not one of them), the next arrival on a belt
  // screen, the airport, its clock and its weather (studio-render.js tokenValues).
  const LIVE_OUT = [['{flight.flight}', 'Flight number'], ['{flight.airline}', 'Airline'], ['{flight.city}', 'City'], ['{flight.place}', 'City alone'], ['{gate}', 'Gate'], ['{flight.time}', 'Time'], ['{flight.status}', 'Status']];
  const LIVE_IN = [['{arrival.flight}', 'Flight number'], ['{arrival.city}', 'City'], ['{arrival.belt}', 'Belt'], ['{arrival.time}', 'Time'], ['{arrival.status}', 'Status']];
  const LIVE_HERE = [['{airport.name}', 'Airport name'], ['{date}', 'Date'], ['{time}', 'Clock'], ['{weather.condition}', 'Weather'], ['{weather.temp}', 'Temperature'], ['{language.next}', 'Next language']];
  // the live words of the flight a kind of screen has; none on a check-in screen
  function liveFlight(family) { return family === 'checkin' ? [] : family === 'bids' ? LIVE_IN : LIVE_OUT; }
  function liveList(where) {
    const family = documentModel.family, flight = liveFlight(family);
    const pages = placed().some(function (part) { return (part.type === 'flight-table' || part.type === 'claim-table') && !isLater(part); }) ? [['The list beside it', [['{list.page}', 'Page number']]]] : [];
    const groups = (flight.length ? [[flight === LIVE_IN ? 'The next flight in' : family === 'gids' ? 'The next flight at the gate' : 'The next flight out', flight]] : []).concat(pages, [['The airport', LIVE_HERE]]);
    return '<details class="easy-live" data-fold="live-' + where + '"' + (foldsOpen['live-' + where] ? ' open' : '') + '><summary>Put in something live</summary>' + groups.map(function (group) {
      return '<p>' + group[0] + '</p><div>' + group[1].map(function (item) { return '<button type="button" data-live="' + item[0] + '" data-live-for="' + where + '">' + item[1] + '</button>'; }).join('') + '</div>';
    }).join('') + '</details>';
  }
  // Put at the cursor, with a space before and after where one is needed; at
  // the end when nobody was in the field yet. Says whether it stands last.
  function putLive(field, live) {
    const here = field.dataset.been === 'yes';
    const before = here ? field.value.slice(0, field.selectionStart) : field.value, after = here ? field.value.slice(field.selectionEnd) : '';
    const piece = (before && !/\s$/.test(before) ? ' ' : '') + live + (after && !/^[\s.,:;!?)]/.test(after) ? ' ' : '');
    if (field.maxLength > 0 && (before + piece + after).length > field.maxLength) { toast('There is no room for more words.'); return false; }
    field.value = before + piece + after;
    field.focus();
    field.setSelectionRange((before + piece).length, (before + piece).length);
    field.dataset.been = 'yes';
    return !after.trim();
  }
  // Do the words of a part, in any language, name a flight that this kind of
  // screen does not offer? A TV would fill them in with the next flight of the
  // whole airport, which is not the one of that counter or belt.
  function namesOtherFlight(module) {
    const flight = liveFlight(documentModel.family);
    return (Render.WORD_PROPS[module.type] || []).some(function (key) {
      const said = JSON.stringify(module.props[key] || '');
      return flight !== LIVE_OUT && /\{(flight\.[a-z]+|gate)\}/i.test(said) || flight !== LIVE_IN && /\{arrival\.[a-z]+\}/i.test(said);
    });
  }
  function withoutLive(text) { return String(text || '').replace(/\{[a-z.]+\}/gi, ' ').replace(/\s+/g, ' ').trim(); }
  // without a letter to translate, it is the same in every language
  function sameEverywhere(text) { return !!String(text || '').trim() && !/\p{L}/u.test(withoutLive(text)); }
  function inNine(make) { const map = {}; NINE.forEach(function (code) { map[code] = make(code); }); return map; }
  // Words that stand in all nine languages though nobody typed them nine
  // times: a ready message, what a TV fills in, or the two together.
  function byItself(value) {
    if (!value || typeof value !== 'object' || !NINE.every(function (code) { return value[code]; })) return false;
    return NINE.every(function (code) { return sameEverywhere(value[code]); }) || isReady(inNine(function (code) { return withoutLive(value[code]); }));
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
    const live = !onBoard() && key !== 'brandName' && key !== 'counters' && module.type !== 'airport-header';
    return '<div class="easy-field"><label for="easyWord-' + key + '">' + label + (lang === 'en' ? '' : ' (' + escapeHTML(languageOf(lang).label) + ')') + '</label>' +
      '<textarea id="easyWord-' + key + '" data-easy-word="' + key + '" rows="2" maxlength="400" placeholder="Type your own words" lang="' + lang + '" dir="' + languageOf(lang).direction + '">' + escapeHTML(wordIn(value, lang)) + '</textarea>' +
      '<p class="easy-langs' + (left ? ' is-short' : '') + '" data-langs="' + key + '">' + languageLine(module, key) + '</p>' +
      // a ready message is a message: not the name of the airport, not a title
      '<div class="easy-row">' + (key === 'brandName' || key === 'counters' || module.type === 'airport-header' ? '' : '<button type="button" class="easy-button" data-easy-ready="' + key + '">Pick a ready message</button>') +
      '<button type="button" class="easy-button" data-easy-nine="' + key + '"' + (value ? '' : ' hidden') + '>Other languages</button></div></div>' + (live ? liveList(key) : '');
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
    easyWindow('The same words in other languages', '<p>Type them, or ask someone who speaks the language. Nothing is translated for you.</p>' + (onBoard() ? '' : liveList('window')) + fields.html, [['Done', function () { easyClose(); done(); }, 'go']]);
    fields.bind();
    if (onBoard()) return;
    const boxes = $$('#easyDialogBody [data-nine]');
    let last = boxes[0], whole = byItself(value);
    boxes.forEach(function (field) {
      field.addEventListener('focus', function () { last = field; field.dataset.been = 'yes'; });
      field.addEventListener('input', function (event) { if (event.isTrusted) whole = false; });
    });
    const typed = function (field) { field.dispatchEvent(new Event('input', { bubbles: true })); };
    $$('#easyDialogBody [data-live]').forEach(function (button) {
      button.addEventListener('click', function () {
        const words = boxes.map(function (field) { return field.value; });
        if (!putLive(last, button.dataset.live) || !whole) { typed(last); return; }
        // a ready message takes it in every language, at its end
        typed(last);
        boxes.forEach(function (field, at) { if (field !== last) { field.value = words[at] + ' ' + button.dataset.live; typed(field); } });
      });
    });
  }

  /* The simple panel ------------------------------------------------------ */

  let keepTimer = null;
  function keepSoon() { clearTimeout(keepTimer); keepTimer = setTimeout(function () { saveDraft(); }, 500); }
  // what was typed and still waits its moment, now
  function keepNow() { if (!keepTimer) return false; saveDraft(); return true; }

  // the canvas as big as its place is (under 1000 px it is as wide as the page)
  // (less: what else the height has to hold)
  function simpleWidth(less) {
    const area = $('.canvas-area');
    const wide = window.matchMedia('(min-width:1000px)').matches;
    const ratio = documentModel.canvas.width / documentModel.canvas.height;
    if (!wide) return Math.max(240, area.clientWidth - 24);
    // its padding, and what stands over and under the picture
    const under = ['#easySet', '#easyUnder', '.easy-example'].reduce(function (sum, id) { const node = $(id); return sum + (node && node.offsetHeight ? node.offsetHeight + 10 : 0); }, 44);
    return Math.max(240, Math.floor(Math.min(area.clientWidth - 40, (area.clientHeight - Math.max(74, under) - (less || 0)) * ratio)));
  }

  function swatches(name, now) {
    const colour = /^#[0-9a-f]{6}$/i.test(now || '') ? now.toLowerCase() : '';
    const own = hexes((cloud.kit || {}).colours).filter(function (one) { return !COLOURS.some(function (item) { return item[0] === one; }); }), kept = own.indexOf(colour) !== -1;
    const mine = cloud.canChange && colour && (kept || !COLOURS.some(function (item) { return item[0] === colour; }));
    return '<div class="easy-swatches" role="group">' + COLOURS.concat(own.map(function (one) { return [one, 'Your colour ' + one]; })).map(function (item) {
      return '<button type="button" class="easy-swatch" data-swatch="' + name + '" data-colour="' + item[0] + '" style="background:' + item[0] + '" title="' + item[1] + '" aria-label="' + item[1] + '" aria-pressed="' + (item[0] === colour) + '"></button>';
    }).join('') + '<label class="easy-swatch easy-any" title="Any colour"><input type="color" data-any-colour="' + name + '" aria-label="Any colour" value="' + escapeHTML(colour || '#ffffff') + '"></label></div>' +
      (mine ? '<p class="easy-line easy-under"><button type="button" class="easy-link" data-kit-colour="' + escapeHTML(colour) + '" data-kept="' + !kept + '">' + (kept ? 'Take it out of your colours' : 'Add it to your colours') + '</button></p>' : '');
  }

  // v24310 - one more choice under the colours of a ground, on a screen that
  // follows one flight: the colour of its airline (Schema.AIRLINE_COLOUR). The
  // colour picked before it is the one with no flight; another pick ends it.
  function airlineChoice(name, on) {
    return Schema.followsOneFlight(documentModel.family) ? onOff('airline-' + name, 'The airline’s colour', on) + (on ? '<p class="easy-line easy-under">It changes with the flight. With no flight, the colour from before.</p>' : '') : '';
  }
  function behindChoices(items) { return Schema.followsOneFlight(documentModel.family) ? items.concat([[Schema.AIRLINE_COLOUR, 'The airline’s colour']]) : items; }
  function behindNow(value) { return value === 'glass' || value === 'solid' || value === Schema.AIRLINE_COLOUR && Schema.followsOneFlight(documentModel.family) ? value : 'none'; }

  /* ── WHEN AN ADVERT SHOWS (v24315) ─────────────────────────────────────
     Each picture of an advert can have its first and last day, its days of the
     week and its hours (props.adTimes, studio-schema.js advertTimes). One is
     picked in the list, and stands on the picture while its times are set.
     They are the picture's own, the same in every look. */
  let adPicked = null;
  const AD_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  function adTimeOf(module, src) { const kept = selectedModuleBase(module); return Schema.advertTimes(kept.props.adTimes).find(function (time) { return time.src === src; }) || { src: src }; }
  function selectedModuleBase(module) { return documentModel.modules.find(function (one) { return one.id === module.id; }) || module; }
  // every picture of an advert, in any look
  function adPlaces(module) {
    return (documentModel.scenes || []).reduce(function (all, look) {
      const entry = look.overrides && look.overrides[module.id];
      return entry && entry.props ? all.concat(Render.adPictures(entry.props)) : all;
    }, Render.adPictures(module.props));
  }
  function keepAdTime(module, time) {
    const kept = selectedModuleBase(module), places = adPlaces(kept);
    const list = Schema.advertTimes(kept.props.adTimes).filter(function (one) { return one.src !== time.src && places.indexOf(one.src) !== -1; });
    const all = Schema.advertTimes(list.concat([time]));
    if (all.length) kept.props.adTimes = all; else delete kept.props.adTimes;
  }
  function adDay(day) {
    const at = new Date(day + 'T12:00:00Z'), year = at.getUTCFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' };
    return window.BoardStrings.date(at, 'en', Object.assign({ month: 'long', day: 'numeric' }, year), 'UTC');
  }
  function adDays(days) {
    const all = days.join('');
    if (all === '12345') return 'Monday to Friday';
    if (all === '67') return 'Saturday and Sunday';
    return days.map(function (day) { return AD_DAYS[day - 1]; }).join(', ');
  }
  // all of it in words, and the few that stand under its picture
  function adSays(time) {
    const dates = time.from && time.until ? time.from === time.until ? 'On ' + adDay(time.from) : adDay(time.from) + ' to ' + adDay(time.until) : time.from ? 'From ' + adDay(time.from) : time.until ? 'Until ' + adDay(time.until) : '';
    const said = [dates, time.days ? adDays(time.days) : '', time.start ? lookHours({ from: time.start, to: time.end }) : ''].filter(Boolean);
    return said.length ? said.join(', ') : 'Always';
  }
  function adStands(time) {
    const state = Schema.advertState(time, Render.dayThere({ airport: documentModel.airport, nowMs: Date.now() }));
    return Object.keys(time).length < 2 ? ['', 'Always'] : { on: ['is-now', 'On now'], off: ['is-off', 'Not now'], later: ['is-off', 'From ' + adDay(time.from || '').replace(/^(\w{3})\w+/, '$1')], over: ['is-over', 'Ended'] }[state];
  }
  function advertPictures(module, pictures) {
    const props = module.props, picked = adPicked && adPicked.id === module.id && pictures.indexOf(adPicked.src) !== -1 ? adPicked.src : '', time = picked ? adTimeOf(module, picked) : null;
    const field = function (kind, name, label, more) { return '<label class="easy-field"><span>' + label + '</span><input type="' + kind + '" data-ad-time="' + name + '" value="' + (time[name] || '') + '"' + (more || '') + '></label>'; };
    return '<h3>Pictures</h3>' + (pictures.length ? '<div class="easy-pictures">' + pictures.map(function (src, index) {
      const stands = adStands(adTimeOf(module, src));
      return '<div class="easy-ad' + (src === picked ? ' is-picked' : '') + '"><button type="button" data-ad-pick="' + index + '" aria-pressed="' + (src === picked) + '" aria-label="When picture ' + (index + 1) + ' shows"><img src="' + escapeHTML(src) + '" alt=""></button>' +
        '<button type="button" class="easy-ad-out" data-ad-out="' + index + '" title="Take it out" aria-label="Take picture ' + (index + 1) + ' out">×</button><small data-ad-stands="' + index + '" class="' + stands[0] + '">' + escapeHTML(stands[1]) + '</small></div>';
    }).join('') + '</div>' : '') + (pictures.length && !picked ? '<p class="easy-line easy-under">Click a picture to say when it shows.</p>' : '') +
      (picked ? '<div class="easy-ad-when"><h3>When does it show?</h3><p class="easy-line" data-ad-says>' + escapeHTML(adSays(time)) + '</p>' +
        '<div class="easy-two">' + field('date', 'from', 'First day', ' min="2000-01-01" max="2999-12-31"') + field('date', 'until', 'Last day', ' min="' + (time.from || '2000-01-01') + '" max="2999-12-31"') + '</div>' +
        '<div class="easy-field"><span>Days</span><div class="easy-choices easy-days" role="group" aria-label="Days">' + AD_DAYS.map(function (name, index) { return '<button type="button" data-ad-day="' + (index + 1) + '" aria-pressed="' + (!time.days || time.days.indexOf(index + 1) !== -1) + '">' + name + '</button>'; }).join('') + '</div></div>' +
        '<div class="easy-two">' + field('time', 'start', 'From') + field('time', 'end', 'To') + '</div>' +
        '<p class="easy-line easy-under">Leave empty what does not matter. The hours are those of the airport.' + (overrideTargetScene() ? ' They are the same in every look.' : '') + '</p>' +
        '<div class="easy-row"><button type="button" class="easy-button" data-ad-do="always"' + (Object.keys(time).length > 1 ? '' : ' hidden') + '>Always show it</button><button type="button" class="easy-button" data-ad-do="done">Done</button></div></div>' : '') +
      '<div class="easy-row"><button type="button" class="easy-button" data-easy="ad-picture"' + (pictures.length >= 8 ? ' disabled' : '') + '>Add a picture</button></div>' +
      (pictures.length > Math.max(1, Schema.togetherOf(props)) ? '<label class="easy-field easy-seconds"><span>Seconds for each picture</span><input type="number" inputmode="numeric" min="3" max="120" data-ad-seconds value="' + (Number(props.seconds) || 8) + '"></label>' : '');
  }
  // What the panel says of the times, said again where it stands. The panel is
  // not drawn again for it: a field drawn again under a hand that types starts
  // from its first number, and a button under a click is gone before it is let go.
  function sayAdverts() {
    const box = $('#easyPanel'), module = selectedModule();
    if (!box || !module || module.type !== 'advertisement') return;
    const pictures = Render.adPictures((effectiveModuleById(module.id) || module).props);
    $$('[data-ad-stands]', box).forEach(function (node) {
      const src = pictures[Number(node.dataset.adStands)];
      if (!src) return;
      const stands = adStands(adTimeOf(module, src));
      node.className = stands[0]; node.textContent = stands[1];
    });
    const says = $('[data-ad-says]', box);
    if (!says || !adPicked || adPicked.id !== module.id) return;
    const time = adTimeOf(module, adPicked.src);
    says.textContent = adSays(time);
    $('[data-ad-do="always"]', box).hidden = Object.keys(time).length < 2;
    $$('[data-ad-day]', box).forEach(function (node) { node.setAttribute('aria-pressed', String(!time.days || time.days.indexOf(Number(node.dataset.adDay)) !== -1)); });
    $$('[data-ad-time]', box).forEach(function (node) {
      const value = time[node.dataset.adTime] || '';
      if (node.dataset.adTime === 'until') node.min = time.from || '2000-01-01';
      // (midnight alone waits for the other hour)
      if (node === document.activeElement || node.value === value && !(node.validity && node.validity.badInput) || !value && node.value === '00:00') return;
      node.value = value;
    });
  }
  function bindAdverts(module, now, on, shown, again) {
    const box = $('#easyPanel'), src = adPicked && adPicked.src, turn = box.dataset.turn;
    const time = function () { return Object.assign({}, adTimeOf(module, src)); };
    const put = function (one) { keepAdTime(module, one); renderCanvas(); sayAdverts(); saveDraft(); };
    on('[data-ad-pick]', 'click', function (button) {
      const pick = Render.adPictures(now().props)[Number(button.dataset.adPick)];
      adPicked = pick === src ? null : { id: module.id, src: pick };
      renderCanvas(); renderEasyPanel(true); again('[data-ad-pick="' + button.dataset.adPick + '"]');
    });
    // What stands in a field, once the hand rests or has left it. A browser says
    // "changed" at every number typed: the 2 of 2027 is the year 2, a 0 empties it.
    const settle = function (input, left) {
      if (turn !== box.dataset.turn || !src) return;
      const name = input.dataset.adTime, value = input.value, one = time(), before = JSON.stringify(one);
      const half = input.validity && input.validity.badInput || value && input.type === 'date' && !Schema.realDay(value);
      if (half || !value && !left) { if (left) sayAdverts(); return; }
      if (input.type === 'date') {
        if (value) one[name] = value; else delete one[name];
        // (a last day before the first one is the same day)
        if (one.from && one.until && one.until < one.from) { if (!left) return; one[name === 'from' ? 'until' : 'from'] = value; }
      } else {
        // one hour alone is from it to midnight, or from midnight to it
        let start = $('[data-ad-time="start"]', box).value, end = $('[data-ad-time="end"]', box).value;
        if (start && start === end && start !== '00:00') { if (left) { toast('From and To are the same hour.'); sayAdverts(); } return; }
        if (start || end) { start = start || '00:00'; end = end || '00:00'; }
        if (start !== end) { one.start = start; one.end = end; } else { delete one.start; delete one.end; }
      }
      if (JSON.stringify(Schema.advertTimes([one])[0] || { src: src }) !== before) put(one); else if (left) sayAdverts();
    };
    $$('[data-ad-time]', box).forEach(function (input) {
      let rest = null;
      const leave = function () { clearTimeout(rest); settle(input, true); };
      input.addEventListener('change', function () { clearTimeout(rest); rest = setTimeout(function () { settle(input, document.activeElement !== input); }, 500); });
      input.addEventListener('blur', leave);
      input.addEventListener('keydown', function (event) { if (event.key === 'Enter') leave(); });
    });
    on('[data-ad-day]', 'click', function (button) {
      const one = time(), day = Number(button.dataset.adDay), days = (one.days || [1, 2, 3, 4, 5, 6, 7]).slice(), at = days.indexOf(day);
      if (at === -1) days.push(day); else days.splice(at, 1);
      if (!days.length) { toast('Keep at least one day, or take the picture out.'); return; }
      one.days = days;
      put(one);
    });
    on('[data-ad-do]', 'click', function (button) {
      if (button.dataset.adDo === 'always') { keepAdTime(module, { src: src }); shown(); again('[data-ad-do="done"]'); return; }
      adPicked = null; renderCanvas(); renderEasyPanel(true);
    });
    on('[data-ad-seconds]', 'change', function (input) {
      const seconds = Math.min(120, Math.max(3, Math.round(Number(input.value)) || 8));
      input.value = seconds;
      commitChoice(module, 'seconds', seconds, 8);
      renderCanvas(); saveDraft();
    });
  }

  function choiceRow(name, items, now) {
    return '<div class="easy-choices" role="group">' + items.map(function (item) {
      return '<button type="button" data-choice="' + name + '" data-value="' + item[0] + '" aria-pressed="' + (item[0] === now) + '">' + item[1] + '</button>';
    }).join('') + '</div>';
  }

  function nearestSize(sizes, value) {
    return Object.keys(sizes).reduce(function (best, key) { return Math.abs(sizes[key] - value) < Math.abs(sizes[best] - value) ? key : best; }, 'medium');
  }
  // the sizes of the letters of a part: a date alone is words, and no longer a clock
  function wordSizes(module) { return WORD_SIZES[isDateAlone(module) ? 'text' : module.type]; }
  function sizeNow(module) {
    if (isLogoPiece(module)) return nearestSize({ small: 9, medium: 14, large: 24 }, module.layout.w);
    if (isGatePiece(module)) { const wide = function (size) { return pieceBox(module.props.shows, size).w; }; return nearestSize({ small: wide('small'), medium: wide('medium'), large: wide('large') }, module.layout.w); }
    if (module.type === 'flight-piece' && module.props.fitBox === true || Schema.fillsFull(module.type, module.props) && module.type !== 'flight-piece') return 'box';
    if (module.type === 'logo') return nearestSize(LOGO_SIZES, sizeOfLogo(module.layout));
    if (module.type === 'sign') return nearestSize(SIGN_SIZES, sizeOfSign(module.layout));
    if (module.type === 'city-photo' || module.type === 'earth-map') return module.layout.w > 97 && module.layout.h > 97 ? 'whole' : nearestSize({ small: 30, medium: 48 }, module.layout.w);
    const sizes = wordSizes(module);
    return sizes ? nearestSize(sizes, Number(module.props.size) || (module.type === 'clock' ? 3.2 : 2)) : nearestSize(BOX_SIZES, module.layout.w);
  }

  // v24334 - a sign: how high it is, in hundredths of the longer side of the
  // screen, so that it is as large on a tall one
  function sizeOfSign(at) { const canvas = documentModel.canvas; return Math.min(at.w * canvas.width, at.h * canvas.height) / Math.max(canvas.width, canvas.height); }
  function signBox(size, at) {
    const canvas = documentModel.canvas, side = SIGN_SIZES[size] * Math.max(canvas.width, canvas.height), w = side / canvas.width, h = side / canvas.height;
    return at ? { x: at.x + (at.w - w) / 2, y: at.y + (at.h - h) / 2, w: w, h: h } : { w: w, h: h };
  }
  // which sign, the circle it stands in, and the colours of both
  function signControls(module, props) {
    const family = documentModel.family, shows = Schema.signShows(props), round = Schema.signRound(props), theirs = props.fillFrom === Schema.AIRLINE_COLOUR && Schema.hasPieces(family), badge = shows === 'emblem';
    const its = Render.signOfFlight(module, seenHere()), worn = its.badge, placeNow = its.code || documentModel.airport.iata;
    const one = function (name) { const drawing = Render.signDrawing(name); return '<button type="button" data-choice="sign" data-value="' + name + '" aria-pressed="' + (name === shows) + '" title="' + SIGN_NAMES[name] + '">' + (drawing ? '<i style="--sign:url(' + drawing + ')"></i>' : name === 'code' ? '<b>' + escapeHTML(placeNow) + '</b>' : '<i class="is-round' + (name === 'emblem' && worn ? worn.how : '') + '"' + (name === 'emblem' && worn ? ' style="background:' + escapeHTML(worn.disc) + ';color:' + escapeHTML(worn.ink) + '">' + worn.html : '>') + '</i>') + '<span>' + SIGN_NAMES[name] + '</span></button>'; };
    const colour = shows === 'circle' || badge ? '' : '<h3>Colour of the sign</h3>' + swatches('color', Render.signInk(module, seenHere())) + (props.color ? '<div class="easy-row"><button type="button" class="easy-button" data-easy="usual-colour">The usual colour</button></div>' : '');
    const circle = round === 'none' || badge ? '' : '<h3>Colour of the circle</h3>' + swatches('fill', theirs ? '' : (Render.signDisc(module, seenHere()) || {}).ground) + (Schema.hasPieces(family) ? onOff('airline-fill', 'The airline’s colour', theirs) + (theirs ? '<p class="easy-line easy-under">It changes with the flight. With no flight, the colour from before.</p>' : '') : '');
    const whose = badge || shows === 'code' || theirs;
    return '<h3>Which sign?</h3><div class="easy-choices is-signs" role="group">' + Schema.signFacts(family).map(one).join('') + '</div>' +
      (badge ? '<p class="easy-line easy-under">It changes with the airline of the flight.</p>' : shows === 'code' ? '<p class="easy-line easy-under">The code of the airport of the flight.</p>' : '') +
      (whose && family === 'fids' ? '<h3>Of which flight?</h3>' + choiceRow('direction', [['departures', 'Next to leave'], ['arrivals', 'Next to come in']], Schema.flightSide(family, props)) : '') +
      (shows === 'arrow' ? '<h3>It points</h3><div class="easy-choices" role="group">' + SIGN_WAYS.map(function (way) { return '<button type="button" data-choice="points" data-value="' + way[0] + '" aria-label="' + way[2] + '" title="' + way[2] + '" aria-pressed="' + (way[0] === (props.points || 'n')) + '">' + way[1] + '</button>'; }).join('') + '</div>' : '') +
      '<h3>The circle round it</h3>' + choiceRow('round', [['shine', 'With a light'], ['plain', 'Plain']].concat(shows === 'circle' ? [] : [['none', 'None']]), round) + colour + circle;
  }
  // what a part stands on is asked of the whole screen as it is shown
  function seenHere() { return Object.assign(renderContext({}), { canvas: documentModel.canvas, screenGround: documentModel.canvas, screenParts: onPicture(Render.effectiveModules(documentModel, selectedScene)) }); }

  // a logo has no letters: it is as big as its place
  function isLogoPiece(module) { return module.type === 'flight-piece' && module.props.shows === 'logo'; }
  function isOwnLogo(module) { return module.type === 'logo' && module.props.whose === 'own'; }
  // v24308 - A LOGO IS AS BIG AS IT LOOKS: a long one and a round one of the
  // same size cover about the same of the screen. shape: how many times wider
  // than high it is; the box takes that shape, so nothing stands empty in it.
  const LOGO_SIZES = { small: 9, medium: 14, large: 24 };
  function logoBox(shape, size, layout) {
    const ratio = documentModel.canvas.width / documentModel.canvas.height, long = Math.min(8, Math.max(0.4, shape || 2.6));
    const side = (typeof size === 'number' ? size : LOGO_SIZES[size]) * Math.sqrt(long);
    let w = Math.min(ratio < 1 ? 80 : 60, side), h = w * ratio / long;
    if (h > 60) { w = w * 60 / h; h = 60; }
    return layout ? { x: layout.x + (layout.w - w) / 2, y: layout.y + (layout.h - h) / 2, w: w, h: h } : { x: 0, y: 0, w: w, h: h };
  }
  function shapeOfBox(layout) { return layout.w * documentModel.canvas.width / (layout.h * documentModel.canvas.height); }
  function sizeOfLogo(layout) { return layout.w / Math.sqrt(shapeOfBox(layout)); }
  // the shape of a picture, 0 when it does not come in two seconds
  function shapeOf(address) {
    return new Promise(function (done) {
      if (!address || typeof window.Image !== 'function') { done(0); return; }
      const picture = new window.Image(), late = setTimeout(function () { done(0); }, 2000);
      picture.onload = function () { clearTimeout(late); done(picture.naturalWidth && picture.naturalHeight ? picture.naturalWidth / picture.naturalHeight : 0); };
      picture.onerror = function () { clearTimeout(late); done(0); };
      picture.src = address;
    });
  }
  // v24324 - a picture is put on in its own shape
  function pictureBox(shape) {
    const ratio = documentModel.canvas.width / documentModel.canvas.height, long = Math.min(8, Math.max(0.2, shape || 1.5));
    const h = Math.min(50, 30 * (ratio < 1 ? 1.8 : 1) * ratio / long);
    return { x: 0, y: 0, w: h * long / ratio, h: h };
  }
  // a photo of a city: a part of the screen, or all of it
  function photoBox(size, layout) {
    if (size === 'whole') return { x: 0, y: 0, w: 100, h: 100 };
    const ratio = documentModel.canvas.width / documentModel.canvas.height, w = (size === 'small' ? 30 : 48) * (ratio < 1 ? 1.8 : 1), h = Math.min(90, w * ratio / 1.6);
    return layout ? { x: layout.x + (layout.w - w) / 2, y: layout.y + (layout.h - h) / 2, w: w, h: h } : { x: 0, y: 0, w: w, h: h };
  }
  // the place a piece of the flight is made in, round the middle of the one it
  // has: as wide and as high as its letters ask for
  function pieceBox(shows, size, layout) {
    const ratio = documentModel.canvas.width / documentModel.canvas.height, sizes = WORD_SIZES['flight-piece'], part = shows === 'logo' ? { small: 9, medium: 14, large: 24 }[size] / 14 : sizes[size] / sizes.medium;
    // (on a tall screen nearly as wide as it, and less high)
    const filled = GATE_BOXES[shows], times = { small: 0.72, medium: 1, large: 1.4 }[size], tall = ratio < 1;
    const w = filled ? Math.min(92, filled[0] * (tall ? 1.84 : 1) * times) : Math.min(96, (PIECE_WIDE[shows] || 30) * part);
    const h = filled ? Math.min(90, filled[1] * (tall ? 0.52 : 1) * times) : Math.min(96, shows === 'logo' ? w * ratio : sizes[size] * ratio * (PIECE_HIGH[shows] || 2.1));
    return layout ? { x: layout.x + (layout.w - w) / 2, y: layout.y + (layout.h - h) / 2, w: w, h: h } : { x: 0, y: 0, w: w, h: h };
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

  // From, To, and the counters to tap: open or closed.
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
      (said ? '<h3>Tap a counter to close it</h3><div class="easy-counters">' + chips.join('') + '</div>' + (range.to > range.from && !overrideTargetScene() ? '<div class="easy-row easy-apart"><button type="button" class="easy-button" data-easy="split">Split in two</button><span class="easy-line">Two signs, each with half of the counters.</span></div>' : '') : '<p class="easy-line easy-under">Empty: the TV shows no counters.</p>');
  }
  // v24330 - ONE SIGN OF COUNTERS BECOMES TWO, side by side or one under the
  // other, in every look of the screen: half of the counters and half of the
  // place for each. Again, and each counter is a part of its own.
  function halvesOf(props, at) {
    const canvas = documentModel.canvas, range = countersOf(props), middle = Math.floor((range.from + range.to) / 2), shut = (props.closedCounters || []).map(Number);
    const way = at.w * canvas.width >= at.h * canvas.height ? ['x', 'w'] : ['y', 'h'], size = (at[way[1]] - 2) / 2;
    return [[range.from, middle], [middle + 1, range.to]].map(function (run, index) {
      const layout = Object.assign({}, at), closed = shut.filter(function (number) { return number >= run[0] && number <= run[1]; });
      layout[way[0]] = at[way[0]] + index * (size + 2); layout[way[1]] = size;
      return { none: run[1] < run[0], layout: tidyBox(layout), props: { counterFrom: run[0], counterTo: run[1], closedCounters: closed } };
    });
  }
  function splitCounters(module) {
    if (overrideTargetScene()) { toast('Go to the usual look first.'); return; }
    const range = countersOf(module.props), way = module.layout.w * documentModel.canvas.width >= module.layout.h * documentModel.canvas.height ? 'w' : 'h';
    if (range.to <= range.from || !roomFor(1)) return;
    if (module.layout[way] < 10) { toast('It is too small to split. Make it larger first.'); return; }
    const was = { props: JSON.parse(JSON.stringify(module.props)), layout: Object.assign({}, module.layout) }, usual = halvesOf(was.props, was.layout);
    const give = function (part, half) {
      delete part.props.counters;
      Object.assign(part.props, half.props); part.layout = half.layout;
      if (!half.props.closedCounters.length) delete part.props.closedCounters;
    };
    const other = Schema.normalizeModule({ type: module.type, enabled: module.enabled, order: module.order, props: was.props, layout: was.layout, section: module.section }, documentModel.family, documentModel.modules.length);
    give(module, usual[0]); give(other, usual[1]);
    const order = inOrder(documentModel.modules); order.splice(order.indexOf(module) + 1, 0, other);
    order.forEach(function (part, index) { part.order = index; });
    documentModel.modules.splice(documentModel.modules.indexOf(module) + 1, 0, other);
    // what a look has of its own goes along: other counters, other closed ones, another place
    (documentModel.scenes || []).forEach(function (scene) {
      const its = scene.overrides && scene.overrides[module.id];
      if (!its) return;
      const halves = halvesOf(Object.assign({}, was.props, its.props), its.layout || was.layout), own = its.props || {}, mine = ['counterFrom', 'counterTo', 'counters', 'closedCounters'].some(function (key) { return own[key] !== undefined; });
      [module, other].forEach(function (part, index) {
        const half = halves[index], entry = JSON.parse(JSON.stringify(its));
        if (its.layout) entry.layout = half.layout;
        if (mine) { delete entry.props.counters; Object.assign(entry.props, half.props); }
        if (mine && half.none) { entry.enabled = false; delete entry.props; }
        scene.overrides[part.id] = entry;
      });
    });
    renderCanvas(); renderEasyPanel();
    saveDraft('Now there are two signs. Each has half of the counters.');
  }
  function bindCounters(box, module, shown) {
    const now = function () { return (effectiveModuleById(module.id) || module).props; };
    const keep = function (range, closed) {
      commitProp(module, 'counterFrom', range.from); commitProp(module, 'counterTo', range.to); commitProp(module, 'counters', null);
      // none closed in a look of a screen that has some closed is said ([])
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
  // (v24330: and the logo of the airline where it is a part of its own)
  function saysAirline(module) { return module.type === 'airline-brand' || module.type === 'flight-assignment' || module.type === 'head-piece' && Schema.headShows(module.props) === 'airline'; }
  // (as the picture has it, js/studio-render.js checkinContext: what is hidden
  // says it only where no header is shown, and a piece of one never)
  function airlineNow() {
    const all = Render.effectiveModules(documentModel, selectedScene).filter(saysAirline), shown = onPicture(all), headed = shown.some(function (module) { return module.type !== 'flight-assignment'; });
    const part = (headed ? shown : all.filter(function (module) { return module.type !== 'head-piece'; })).find(function (module) { return module.props.airline; });
    return part ? String(part.props.airline) : '';
  }
  // What was brought from another screen takes the airline of this one, in every
  // look. Where nobody chose one here yet, the screen takes the one it brings.
  function airlinesIn() { return documentModel.family === 'checkin' && documentModel.modules.some(saysAirline) ? looksAll().map(function (look) { let its = ''; inLook(look, function () { its = airlineNow(); }); return its; }) : null; }
  function takesAirline(made, here) {
    const say = made.filter(saysAirline), brings = say.map(function (module) { return module.props.airline; }).find(Boolean) || '';
    if (!here || !say.length) return;
    const nobody = !here.some(Boolean) && allAirlinesSaid().indexOf(documentModel.id) === -1 && !(cloud.docs[documentModel.id] && cloud.docs[documentModel.id].published);
    if (nobody && brings) { asOneHead(function () { inLook('default', function () { setAirline(brings); }); }); return; }
    if (here.length === 1 && say.every(function (module) { return (module.props.airline || '') === here[0]; })) return;
    asOneHead(function () {
      say.forEach(function (module) {
        looksAll().forEach(function (look, index) {
          inLook(look, function () {
            commitProp(module, 'airline', index && here[index] === here[0] ? null : here[index] || null);
            if (index && !here[index] && here[0]) { const entry = overrideEntry(module.id); entry.props = Object.assign({}, entry.props, { airline: '' }); }
          });
        });
      });
    });
  }
  function setAirline(code) {
    const look = overrideTargetScene(), before = airlineNow();
    documentModel.modules.forEach(function (module) {
      // ("Always" was said of the airline before: this one has to be asked)
      if (module.type === 'checkin-steps' && before && before !== code && (effectiveModuleById(module.id) || module).props.sayHours === 'yes') commitChoice(module, 'sayHours', hoursUsual(), hoursUsual());
      if (!saysAirline(module)) return;
      commitProp(module, 'airline', code || null);
      // all of them, in a look of a screen that has one
      if (look && !code && module.props.airline) { const entry = overrideEntry(module.id); entry.props = Object.assign({}, entry.props, { airline: '' }); }
    });
    if (!look) sayAllAirlines(documentModel.id, !code);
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
    const modules = Render.effectiveModules(documentModel, selectedScene);
    const there = function (types) { return modules.find(function (module) { return module.enabled !== false && types.indexOf(module.type) !== -1; }); };
    const airline = there(['airline-brand']) || there(['flight-assignment']) || modules.find(function (module) { return module.enabled !== false && saysAirline(module); }), now = airlineNow();
    // (v24330: every sign of counters, the lowest numbers first)
    const desks = modules.filter(function (module) { return module.enabled !== false && module.type === 'counter-status'; }).sort(function (a, b) { return countersOf(a.props).from - countersOf(b.props).from; });
    const name = now ? (window.FIDS_SHARED_AIRLINE || {})[now] || now : 'All airlines';
    const row = function (module, label, says) { return module ? '<button type="button" data-part="' + escapeHTML(module.id) + '"><strong>' + label + '</strong><span>' + escapeHTML(says) + '</span></button>' : ''; };
    const rows = row(airline, 'Airline', name) + desks.map(function (module) { return row(module, 'Counters', countersSaid(module.props) || 'Which ones?'); }).join('');
    return rows ? '<div class="board-list easy-parts">' + rows + '</div>' : '';
  }

  // What is not on the picture: the hidden parts, and on a check-in screen the
  // deleted parts of its kind. The parts the Studio once drew for a flight
  // list, a gate or a belt are made no more.
  function hiddenParts() {
    const all = Render.effectiveModules(documentModel, selectedScene), whole = [];
    const off = all.filter(function (module) { return module.enabled === false; }).map(function (module) {
      const only = selectedScene === 'default' ? looksOf(documentModel).filter(function (look) { return look.overrides[module.id] && look.overrides[module.id].enabled; }) : [];
      const said = only.length ? ' (in “' + lookName(only[0]) + '”)' : '';
      // v24308 - a section that is hidden as a whole is one line, and comes back as one
      const mates = module.section ? all.filter(function (other) { return other.section === module.section; }) : [];
      if (mates.length && mates.every(function (other) { return other.enabled === false; })) {
        if (whole.indexOf(module.section) !== -1) return null;
        whole.push(module.section);
        return { ids: mates.map(function (other) { return other.id; }), name: sectionById(module.section).name + said };
      }
      return { id: module.id, name: (partName(module) || module.type) + said };
    }).filter(Boolean);
    const gone = (documentModel.family === 'checkin' ? Schema.MODULE_REGISTRY.checkin : []).filter(function (part) { return !documentModel.modules.some(function (module) { return module.type === part.type; }); })
      .map(function (part) { return { type: part.type, name: PLAIN_NAMES[part.type] || part.label }; });
    return off.concat(gone);
  }

  // which folds of the panel are open: all closed when another part is picked
  let foldsOpen = {};
  function fold(name, title, inside) { return '<details class="easy-fold" data-fold="' + name + '"' + (foldsOpen[name] ? ' open' : '') + '><summary>' + title + '</summary>' + inside + '</details>'; }
  // v24321 - one picture over the TVs of a row (Render spreadOf)
  function spreadControl(props) {
    return documentModel.family !== 'fids' && documentModel.family !== 'bids' ? '' : onOff('spread', 'One picture over TVs side by side', props.spread === true) +
      (props.spread === true ? '<p class="easy-line">Each TV shows its piece. Pick the TVs with “TVs side by side”. It fills them, so a wide picture is best.</p>' : '');
  }
  function onOff(name, label, on) { return '<button type="button" class="easy-onoff" role="switch" data-onoff="' + name + '" aria-checked="' + !!on + '"><i></i><span>' + label + '</span></button>'; }
  function nearest(values, now) { return String(values.reduce(function (best, value) { return Math.abs(value - now) < Math.abs(best - now) ? value : best; })); }

  // v24328 - THE LETTERS OF A PART: its typeface, capitals, and how large they
  // are to the pixel. (Of a picture of the sky, a logo or a box: none.)
  function hasLetters(module) { return Schema.LETTERS.font.indexOf(module.type) !== -1 && !isLogoPiece(module) && !isHeadArt(module) && !isArtPiece(module) && (module.type !== 'advertisement' || !!(module.props.headline || module.props.body)) && (module.type !== 'sign' || Schema.signShows(module.props) === 'code'); }
  function fillsItsBox(module) { return module.type === 'flight-piece' && module.props.fitBox === true || Schema.fillsFull(module.type, module.props); }
  function letterPixels(module) { return Math.round(lettersOf(module) * documentModel.canvas.width / 100); }
  // (words, and the title of a fact, are in capitals until that is switched off)
  function inCapitalsAlways(module) { return module.type === 'text' || module.type === 'flight-piece' && Schema.isTitle(module.props); }
  function letterControls(module) {
    const type = module.type, props = module.props, full = fillsItsBox(module), exact = !full && lettersOf(module) > 0;
    return '<h3>Typeface</h3>' + typefaces('font', Schema.fontOf(type, props)) + '<p class="easy-line easy-under">Japanese, Chinese and Arabic keep their own letters.</p>' +
      (Schema.LETTERS.uppercase.indexOf(type) !== -1 && !isGatePiece(module) && !isStepPiece(module) ? onOff('uppercase', 'Capital letters', inCapitalsAlways(module) ? props.uppercase !== false : props.uppercase === true) : '') +
      (type === 'text' || type === 'flight-piece' && props.only ? onOff('airy', 'Farther from each other', props.airy >= 0.1) : '') +
      (exact ? '<h3>How high</h3><div class="easy-count"><button type="button" data-letters="-1" aria-label="Smaller">−</button><input type="number" inputmode="numeric" data-letters-size aria-label="How high the letters are" value="' + letterPixels(module) + '"><button type="button" data-letters="1" aria-label="Larger">+</button></div><p class="easy-line easy-under">' + (lettersCut(module.id) ? 'Smaller on the picture now: its box is full.' : 'In pixels of the screen.') + '</p>' : '');
  }
  // the letters as high as that, and a line of them has room in the box
  function keepLetters(module, pixels) {
    const canvas = documentModel.canvas, its = effectiveModuleById(module.id) || module, at = its.layout;
    const size = Math.round(Math.min(Schema.lettersMost(its.props), Math.max(Schema.LETTERS.least, pixels / canvas.width * 100)) * 100) / 100;
    if (!Number.isFinite(size) || size === lettersOf(its)) return false;
    const more = size > lettersOf(its), high = Math.min(100, size * canvas.width / canvas.height * 1.2);
    commitSize(module, size);
    if (more && high > at.h) commitLayout(module, clampLayout({ x: at.x, y: at.y + (at.h - high) / 2, w: at.w, h: high }, moduleKeepsSafe(module), module));
    return true;
  }
  // (drawn smaller than that: its box is too small for them)
  function lettersCut(id) {
    const its = effectiveModuleById(id), seen = lettersSeen(id), wide = ($('#studioCanvas') || {}).clientWidth || 0;
    return !!its && !!wide && seen > 0 && seen < lettersOf(its) / 100 * wide * 0.97;
  }

  // the part as it is in the look that is being changed
  function partControls(module) {
    const type = module.type;
    const props = module.props;
    const look = overrideTargetScene();
    let html = '';
    const later = isLater(module);
    if (type === 'flight-table' && documentModel.family === 'gids') html += (later ? '<p class="easy-line">The flights of today after the one on the screen. As many as its box takes.</p>' : '') + '<h3>Which flights?</h3>' + choiceRow('later', [['all', 'All of the gate'], ['later', 'Only the later ones']], later ? 'later' : 'all');
    if (later) html += onOff('showTitle', 'Its title above it', props.showTitle !== false) + '<h3>Colour</h3>' + swatches('color', props.color || Render.pieceInk(documentModel.canvas, props)) + behindControl(module);
    if (type === 'flight-table' && !later) html += '<h3>Shows</h3>' + choiceRow('direction', [['departures', 'Departures'], ['arrivals', 'Arrivals']], props.direction === 'arrivals' ? 'arrivals' : 'departures');
    if (type === 'claim-table' && documentModel.family === 'bids' && Schema.madeFromEmpty(documentModel)) html += '<h3>Which flights?</h3>' + choiceRow('oneBelt', [['all', 'Every belt'], ['one', 'Of one belt']], props.oneBelt === true ? 'one' : 'all') + (props.oneBelt === true ? '<p class="easy-line easy-under">The belt of the next flight, or that of the TV.</p>' : '');
    if (type === 'flight-table' && !later || type === 'claim-table' || type === 'flight-assignment' && Schema.rowOf(type, props.row)) html += '<h3>Flights at a time</h3><div class="easy-count"><button type="button" data-rows="-1" aria-label="Fewer">−</button><output>' + (Number(props.maxRows) || 5) + '</output><button type="button" data-rows="1" aria-label="More">＋</button></div>';
    // v24310 - letters to read from across a hall: fewer facts of a flight, each larger
    const drawn = mayOwnRow(module) && Schema.rowOf(type, props.row);
    if (mayOwnRow(module) && !drawn && type !== 'flight-assignment') html += onOff('big', 'Large letters', props.big === true);
    if (mayOwnRow(module)) html += '<h3>Its rows</h3><p class="easy-line">' + (drawn ? 'You laid out the row yourself.' : 'Lay out one row the way you like it. Every flight follows it.') + '</p><div class="easy-row"><button type="button" class="easy-button" data-row-do="open">' + (drawn ? 'Change the row' : 'Lay out the row') + '</button></div>' + (type === 'flight-assignment' ? '' : behindControl(module));
    if (type === 'flight-piece') html += pieceControls(module);
    if (type === 'logo') html += logoLines(module);
    if (type === 'city-photo') html += photoLines(module);
    if (type === 'earth-map') html += earthLines(module);
    if (type === 'checkin-steps') html += !isDeskPiece(module) ? deskStepLines(props) : Schema.pieceOnly(props) === 'under' ? hoursLines(props) : '';
    if (type === 'gate-flight') html += '<p class="easy-line">Shows the next flight at the gate of the TV.</p>';
    if (type === 'belt-hero') html += '<p class="easy-line">Shows the next flight with bags, and its belt.</p>';
    if (type === 'destination-weather') html += '<p class="easy-line">Shows the weather where the next flight goes.</p>';
    if (saysAirline(module)) {
      html += '<div class="easy-field"><label for="easyAirline">' + (type !== 'flight-assignment' ? 'Which airline?' : 'Flights of which airline?') + '</label><select id="easyAirline" data-airline>' + airlineOptions(airlineNow()) + '</select><p class="easy-line easy-under" data-no-flights>' + escapeHTML(noFlightsLine(airlineNow())) + '</p></div>';
    }
    if (type === 'airline-brand') html += isBareHeader(module) ? bareLines(props) : headPieces(props);
    if (type === 'head-piece') html += headControls(module);
    if (type === 'flight-assignment' && !drawn) html += flightPieces(props);
    if (type === 'counter-status') html += counterControls(props);
    (Render.WORD_PROPS[type] || []).forEach(function (key) {
      // the counters have their own control: these words only where a design has them
      if ((type === 'airline-brand' || type === 'head-piece') && key === 'counters' && !props.counters) return;
      html += wordControl(module, key);
    });
    if (type === 'advertisement') {
      const pictures = Render.adPictures(props);
      if (!pictures.length && props.quiet === true) html += '<p class="easy-line">With no picture yet, the TV shows what is behind it.</p>';
      const many = pictures.length > 1 ? Schema.togetherOf(props) : 0;
      html += advertPictures(module, pictures) + (pictures.length > 1 ? '<h3>Show together</h3>' + choiceRow('together', [['1', 'One']].concat(Schema.TOGETHER.map(function (count) { return [String(count), String(count)]; })), String(many || 1)) + (many ? '<p class="easy-line easy-under">Side by side, each one whole.</p>' : '') : '') + (!pictures.length || many || props.spread === true && spreadControl(props) ? '' : '<h3>In its place</h3>' + choiceRow('showAll', [['all', 'Show all of it'], ['fill', 'Fill the place']], props.showAll === true ? 'all' : 'fill') + (props.showAll === true ? '' : focusRow('focus', keptFocus(props.focus)))) +
        (pictures.length && !many ? spreadControl(props) : '');
    }
    if (type === 'image') html += '<div class="easy-row"><button type="button" class="easy-button" data-easy="picture">Choose another picture</button></div>' + (props.spread === true && spreadControl(props) ? '' : '<h3>In its place</h3>' + choiceRow('fit', [['contain', 'Show all of it'], ['cover', 'Fill the place']], props.fit === 'cover' ? 'cover' : 'contain') + (props.fit === 'cover' ? focusRow('focus', keptFocus(props.focus)) : '')) +
      (props.fit === 'cover' || props.spread === true && spreadControl(props) ? darkerRow('shade', DARKER, Schema.shadeOf(props.shade)) : '') + spreadControl(props);
    if (type === 'city-photo') html += darkerRow('shade', DARKER, Schema.shadeOf(props.shade));
    if (type === 'airport-header' && !look) html += logoControl();
    // a clock on a check-in screen is as big as its place, in the ink of the other cards
    const card = type === 'clock' && documentModel.family === 'checkin';
    if (type === 'clock' && !isDateAlone(module)) html += onOff('showDate', 'Show the date', props.showDate !== false) + onOff('clock24', '24-hour clock in every language', props.clock24 === true);
    const desk = isDeskPiece(module), step = isStepPiece(module), piece = type === 'flight-piece' || desk, logo = piece && props.shows === 'logo' || type === 'logo', sky = piece && isArtPiece(module);
    // (v24331: the light behind a step and the arrow to the next have a colour too)
    // (and so has a sign of the boards; the picture of a plane and the sky have their own)
    if (type === 'text' && documentModel.family === 'checkin' && checkinPair(documentModel).length > 1) html += '<h3>Its two languages</h3>' + choiceRow('halves', [['side', 'Side by side'], ['under', 'One under the other']], props.halves === 'side' ? 'side' : 'under');
    html += pairControl(module, props);
    const sign = sky && isGateFact(module) && props.shows !== 'aircraft' && Schema.pieceOnly(props) === 'icon';
    if (sky && (sign || Schema.pieceOnly(props) !== 'icon')) html += '<h3>Colour</h3>' + swatches('color', props.color || (desk ? '#68bbf3' : sign ? Render.pieceInk(documentModel.canvas, props) : '#ffffff'));
    const behind = Schema.behindOf(type, props), usual = function (ink) { return behind && !card ? Render.inkBehind(module, '#ffffff') : ink; };
    if (piece && !logo && !sky && (props.shows !== 'status' || !Schema.saysFact(props))) html += '<h3>Colour</h3>' + swatches('color', props.color || (desk ? '#ffffff' : usual(Render.pieceInk(documentModel.canvas, props)))) + inkLine(module);
    if (type === 'text' || type === 'clock') html += '<h3>Colour</h3>' + swatches('color', props.color || (card ? '' : usual(isDateAlone(module) ? '#9db4cf' : '#ffffff'))) + (card ? '' : inkLine(module));
    if (type === 'clock' && !card && props.showDate !== false && props.showTime !== false) html += '<h3>Colour of the date</h3>' + swatches('dateColor', props.dateColor || usual('#9db4cf'));
    const theirs = type === 'box' && Schema.wearsTheirs(props) && Schema.followsOneFlight(documentModel.family), inked = type === 'box' && props.fillFrom === Schema.INK_COLOUR, carded = type === 'box' && documentModel.family === 'checkin' && props.fillFrom === Schema.CARD_COLOUR, ports = Schema.wearsTheAirport(type, props), lit = Schema.isBand(type, props);
    if (type === 'box') html += (behind ? '<p class="easy-line">Take the picture out to see its colour again.</p>' : '<h3>Colour</h3>' + swatches('fill', theirs || inked || carded || ports ? '' : props.fill || '#f9c20b') + (inked || carded ? '' : onOff('airport-fill', 'The airport’s colours', ports)) + airlineChoice('fill', theirs) + (theirs ? choiceRow('fillFrom', [[Schema.AIRLINE_COLOUR, 'Their dark one'], [Schema.AIRLINE_BRIGHT, 'Their bright one']], props.fillFrom) : '') +
      (theirs || inked || carded || ports || isThin(module) ? '' : onOff('lit', 'Light in the middle, for a logo', lit)) +
      (theirs || inked || carded || lit || isThin(module) ? '' : onOff('two-colours', 'It runs into a second colour', !!Render.runsInto(props)) + (Render.runsInto(props) ? '<h3>Second colour</h3>' + swatches('fill2', props.fill2) : '')) +
      (props.lean === undefined ? '' : onOff('lean', 'Slanted edge', props.lean === true)) +
      (documentModel.family === 'checkin' && isThin(module) ? onOff('ink-fill', 'The colour of the words beside it', inked) : documentModel.family === 'checkin' ? onOff('card-fill', 'The same as the other parts', carded) : '')) +
      (isThin(module) ? (behind ? '<div class="easy-row"><button type="button" class="easy-button" data-easy="no-behind">Take the picture out</button></div>' : '') + thickness(module) : '<h3>A picture in it</h3>' + (behind ? pictureLines(module, behind) : '<div class="easy-row"><button type="button" class="easy-button" data-easy="behind-picture">Choose a picture</button></div>'));
    // (those that are as big as their box, however big it is)
    const filled = isGatePiece(module);
    if (props.shows === 'aircraft' && Schema.pieceOnly(props) === 'under') html += '<h3>When it comes</h3>' + choiceRow('stand', [['beside', 'On one line'], ['over', 'On a second line']], props.stand === 'over' ? 'over' : 'beside');
    if (step) html += '<h3>Its sign</h3>' + choiceRow('stand', [['beside', 'Beside its words'], ['over', 'Over its words']], props.stand === 'over' ? 'over' : 'beside');
    if ((piece && !logo && !desk || type === 'text' || type === 'clock') && !card) html += behindControl(module);
    if ((desk || ['text', 'clock', 'box', 'image', 'flight-piece', 'logo', 'city-photo', 'earth-map', 'sign'].indexOf(type) !== -1) && !card && !sky && !isThin(module)) {
      const full = Schema.fillsFull(type, props), most = desk || step ? '' : onOff('fitFull', 'Fill its box', full);
      if (piece && Schema.ofAPart(props)) html += '<h3>Size</h3>' + (full ? '' : '<div class="easy-row"><button type="button" class="easy-button" data-easy="smaller">Smaller</button><button type="button" class="easy-button" data-easy="bigger">Bigger</button></div>') + most;
      else html += '<h3>Size</h3>' + choiceRow('size', type === 'city-photo' || type === 'earth-map' ? PHOTO_SIZES : piece && !logo && !filled || type === 'text' || type === 'clock' ? SIZES.concat([['box', 'Fill its box']]) : SIZES, sizeNow(module));
    }
    if (!step && (type === 'text' && !Schema.movesOf(type, props) || piece && (!filled || props.shows === 'todo') || logo) && !(sky && Schema.pieceOnly(props) !== 'icon')) html += (logo || filled || sky ? '' : '<h3>Thickness</h3>' + choiceRow('weight', [['400', 'Thin'], ['700', 'Normal'], ['900', 'Bold']], nearest([400, 700, 900], Number(props.weight) || 700))) +
      '<h3>Line up</h3>' + choiceRow('align', [['left', 'Left'], ['center', 'Middle'], ['right', 'Right']], props.align === 'center' || props.align === 'right' || props.align === 'left' ? props.align : type === 'logo' || filled || sky ? 'center' : alignUsual(module));
    if (type === 'sign') html += signControls(module, props);
    // v24334 - words that stand, or move past as at the foot of the boards
    if (type === 'text') html += '<h3>Do they move?</h3>' + choiceRow('moves', [['none', 'No'], ['slow', 'Slowly'], ['normal', 'Normal'], ['fast', 'Fast']], Schema.movesOf(type, props) || 'none') + (Schema.movesOf(type, props) && turnsOf(documentModel).length > 1 ? '<p class="easy-line easy-under">They say each language, one after the other.</p>' : '');
    if (type === 'clock' && !card) html += '<h3>Thickness</h3>' + choiceRow('clock-thick', isDateAlone(module) ? [['400', 'Thin'], ['700', 'Normal'], ['900', 'Bold']] : [['400', 'Thin'], ['800', 'Normal'], ['900', 'Bold']], nearest(isDateAlone(module) ? [400, 700, 900] : [400, 800, 900], Number(props.thick) || (isDateAlone(module) ? 400 : 800))) +
      '<h3>Line up</h3>' + choiceRow('lineUp', [['left', 'Left'], ['center', 'Middle'], ['right', 'Right']], props.lineUp === 'left' || props.lineUp === 'center' ? props.lineUp : 'right');
    if (hasLetters(module)) html += fold('letters', 'Letters', letterControls(module));
    // a logo that cannot be read on the background: a plate behind it, never by
    // itself (an older one can have a ground of words: another choice clears it)
    if (logo) html += groundChoices('plate', piece ? behindChoices([['none', 'Nothing'], ['white', 'White'], ['dark', 'Dark']]) : [['none', 'Nothing'], ['white', 'White'], ['dark', 'Dark']], behind ? behind.picture ? 'picture' : 'colour' : props.plate === 'white' || props.plate === 'dark' || piece && props.plate && behindNow(props.plate) === props.plate ? props.plate : props.surface === 'glass' || props.surface === 'solid' ? '' : 'none', groundLines(module));
    // v24310 - in white, on a dark ground: where the airport has such a logo
    if (type === 'logo' && (props.logoAs !== 'name' || props.src)) html += whiteLines(module);
    if (piece && logo) html += '<h3>Show</h3>' + choiceRow('logoAs', [['sign', 'Its sign'], ['name', 'Its name']], props.logoAs || ($('#studioCanvas [data-module-id="' + module.id + '"] .fx-piece-lettering') ? 'name' : 'sign'));
    if (airlineLogosHere(module)) html += '<div class="easy-row"><button type="button" class="easy-button" data-easy="airline-logos">Logos of the airlines</button></div>';
    // what is in front is the same in every look
    if (!look && documentModel.modules.length > 1) {
      html += '<h3>Where things overlap</h3><div class="easy-row easy-steps">' + ORDERS.map(function (item) { return '<button type="button" class="easy-button" data-easy="' + item[0] + '">' + item[1] + '</button>'; }).join('') + '</div>';
    }
    const here = samePlace(module);
    if (here.length) html += '<h3>Also in this place</h3>' + partLines(here);
    // seen when a look comes on, so only where there is one, or where the part
    // has one already (a TV plays it when the screen starts): it can be undone
    const comes = props.entrance === 'fade' || props.entrance === 'slide' ? props.entrance : 'none';
    if (looksOf(documentModel).length || comes !== 'none') {
      html += '<h3>Comes on</h3>' + choiceRow('entrance', [['none', 'At once'], ['fade', 'Fading in'], ['slide', 'Sliding up']], comes) +
        (comes === 'none' ? '' : '<h3>How fast</h3>' + choiceRow('entranceMs', [['400', 'Quick'], ['800', 'Normal'], ['1500', 'Slow']], nearest([400, 800, 1500], Number(props.entranceMs) || 800)));
    }
    if (mayFrame(module) && !isThin(module)) html += fold('frame', 'Frame and corners', frameLines(module));
    html += fold('exact', 'Exact place and size', exactControls(module));
    return html;
  }

  // the ready grounds, and where the part can have them a colour or a picture
  function groundChoices(name, items, now, under) {
    const all = items.slice(0, 3).concat([['colour', 'A colour'], ['picture', 'A picture']], items.slice(3));
    return '<h3>Behind it</h3>' + choiceRow(name, all, now).replace('class="easy-choices"', 'class="easy-choices is-many"') + under;
  }
  function behindControl(module) {
    const props = module.props, its = Schema.behindOf(module.type, props), list = mayOwnRow(module), items = list ? [['none', 'Nothing']] : behindChoices([['none', 'Nothing'], ['glass', 'Half dark'], ['solid', 'Dark']]);
    if (Schema.BEHIND.types.indexOf(module.type) === -1) return '<h3>Behind it</h3>' + choiceRow('surface', items, behindNow(props.surface));
    return groundChoices('surface', items, its ? its.picture ? 'picture' : 'colour' : list ? 'none' : behindNow(props.surface), groundLines(module)) + (module.type === 'text' && its && its.colour ? onOff('lean', 'Slanted edge', props.lean === true) : '') + (list && its ? '<p class="easy-line">' + ((Schema.rowOf(module.type, props.row) || {}).gap === 'none' ? 'The rows touch, so little of it is seen. Give them room in “Lay out the row”.' : 'It is seen between the rows.') + '</p>' : '');
  }

  // Whose logo it is, and where it is changed. That of the company is one for
  // the whole airport: whoever changes it is told so (chooseOwnLogo).
  const PHOTO_SIZES = [['small', 'Small'], ['medium', 'Medium'], ['whole', 'Whole screen']];
  // v24329 - its white version, which takes its place on something dark: there is
  // one for some, and for any other whoever may change the airport brings it
  function whiteLines(module) {
    const white = whiteHere(module), own = (cloud.kit.whites || {})[colourLogo(module)], may = cloud.canChange && !!colourLogo(module) && !overrideTargetScene();
    const button = function (what, label) { return '<button type="button" class="easy-button" data-easy="' + what + '">' + label + '</button>'; };
    return (white ? onOff('white', 'In white, on a dark colour', module.props.white === true) : '') +
      (may ? '<div class="easy-row">' + button('white-logo', white ? 'Another white version' : 'Add a white version') + (own ? button('no-white', 'Take it out') : '') + '</div>' : '');
  }
  function airlineLogosHere(module) {
    const type = module.type;
    return cloud.canChange && !overrideTargetScene() && (type === 'flight-piece' && module.props.shows === 'logo' || ['flight-table', 'claim-table', 'airline-brand', 'flight-assignment'].indexOf(type) !== -1);
  }
  function logoLines(module) {
    const iata = escapeHTML(documentModel.airport.iata);
    // v24322 - another one, in this place only (wearLogo)
    const own = module.props.whose === 'own', chosen = Render.safePicture(module.props.src), button = function (what, label) { return '<button type="button" class="easy-button" data-easy="' + what + '">' + label + '</button>'; };
    const back = (chosen && overrideTargetScene() ? button('first-logo', own ? 'Your logo' : 'The airport logo') : '') +
      (logoHere(module) ? button('usual-logo', overrideTargetScene() ? 'As in the usual look' : own ? 'Back to your logo' : 'Back to the airport logo') : '');
    const other = '<div class="easy-row"><button type="button" class="easy-button" data-easy="other-logo">Choose another logo</button>' + back + '</div>';
    const everywhere = function (what, label) { return cloud.canChange && !overrideTargetScene() ? '<div class="easy-row">' + button(what, label) + '</div>' : ''; };
    if (chosen) return '<p class="easy-line">A logo you chose, for this place only.</p>' + other + (own ? '' : everywhere('logo-everywhere', 'Use it on every screen of ' + iata));
    const named = onOff('logoAs', 'Its name in place of the logo', module.props.logoAs === 'name');
    if (!isOwnLogo(module) && documentModel.brand && documentModel.brand.logo) return '<p class="easy-line">The logo you chose for this screen.</p>' + other + (overrideTargetScene() ? '' : '<div class="easy-row">' + button('no-logo', 'Back to the airport logo') + '</div>') + named;
    if (!isOwnLogo(module)) return cloud.kit.airport ? '<p class="easy-line">The logo you chose for every screen of ' + iata + ' made here.</p>' + other + everywhere('logo-nowhere', 'Take it off every screen') + named
      : '<p class="easy-line">The logo ' + iata + ' has on the boards. It fills in by itself.</p>' + other + named;
    const said = '<p class="easy-line">The logo of your company. Every screen of ' + iata + ' that has it shows the same one.</p>';
    if (!cloud.signedIn) return said + '<p class="easy-line">Sign in to choose it.</p>';
    return said + (cloud.canChange ? '<div class="easy-row"><button type="button" class="easy-button" data-easy="own-logo">' + (cloud.kit.logo ? 'Change your logo' : 'Choose your logo') + '</button>' + (cloud.kit.logo ? button('own-nowhere', 'Take it off every screen') : '') + '</div>'
      : '<p class="easy-line">Only an Admin or a Manager of ' + iata + ' can change it.</p>');
  }
  // v24310 - the steps of check-in: which ones, and from when the first. A
  // flight list is of no one airline: there it is said or it is not.
  function hoursUsual() { return documentModel.family === 'checkin' ? 'auto' : 'no'; }
  function deskStepLines(props) {
    return '<h3>Shows</h3>' + onOff('stepOnline', DESK_NAMES.stepOnline, props.stepOnline !== false) + onOff('stepBags', DESK_NAMES.stepBags, props.stepBags !== false) + onOff('stepSecurity', DESK_NAMES.stepSecurity, props.stepSecurity !== false) + (props.stepOnline === false ? '' : hoursLines(props));
  }
  function hoursLines(props) {
    const known = hoursUsual() === 'auto', now = props.sayHours === 'yes' || props.sayHours === 'no' ? props.sayHours : hoursUsual();
    return '<h3>“From 24 hours before departure”</h3>' + choiceRow('sayHours', (known ? [['auto', 'When we know it']] : []).concat([['yes', 'Always'], ['no', 'Never']]), now) +
        '<p class="easy-line">' + (known ? 'We know it of Air Canada, PAL Airlines, Porter and WestJet. For another airline, ask them first.' : 'Ask the airlines first: not all of them open it a day before.') + '</p>';
  }
  // v24317 - whether the Earth is all over the screen, under its other parts
  function earthUnder(module) { return Render.isWholeEarth(module) && placed().filter(function (other) { return other.enabled !== false; }).length > 1; }
  // the Earth: whose way is on it, and on a flight list of which flights
  function earthLines(module) {
    const family = documentModel.family, side = Schema.flightSide(family, module.props), route = Schema.earthRoute(family, module.props, earthUnder(module));
    return '<p class="easy-line">The Earth as it is now, by day and by night.</p>' +
      '<h3>What is on it?</h3>' + choiceRow('route', [['list', 'All flights'], ['one', 'The next flight'], ['none', 'Only the Earth']], route) +
      (family === 'fids' && route !== 'none' ? '<h3>Which flights?</h3>' + choiceRow('direction', [['departures', 'Departures'], ['arrivals', 'Arrivals']], side) : '');
  }
  function photoLines(module) {
    const family = documentModel.family, side = Schema.flightSide(family, module.props);
    // v24310 - or the city of the airport itself, always
    const here = module.props.here === true, which = '<h3>Which city?</h3>' + choiceRow('here', [['there', 'The city of the flight'], ['here', 'Our own city']], here ? 'here' : 'there');
    if (here) return which + '<p class="easy-line">By day or at night. A city we have no photo of shows nothing.</p>';
    // (all over the screen it is behind the rest, which has its own places)
    const more = family === 'gids' && !Render.isWholePhoto(module), instead = more && module.props.instead === true;
    return which + (family === 'fids' ? '<h3>Of which flight?</h3>' + choiceRow('direction', [['departures', 'Next to leave'], ['arrivals', 'Next to come in']], side) : '') +
      '<p class="easy-line">' + (side === 'arrivals' ? 'The city the flight comes from' : 'The city the flight goes to') + ', by day or at night. With no flight, the city of the airport.' + (instead ? '' : ' A city we have no photo of shows nothing.') + '</p>' +
      (more ? onOff('instead', 'With no photo, say more about the flight', instead) : '');
  }

  // v24333 - TWO LANGUAGES TOGETHER, or one after the other, where the part says
  // words and the screen has two languages or more (studio-schema.js bothOf)
  function pairControl(module, props) {
    const langs = Render.languagesOf(documentModel), ways = Schema.bothWays(module.type, props), now = Schema.bothOf(module.type, props, documentModel.family);
    if (documentModel.family === 'checkin' || langs.length < 2 || !saysTwo(module.type, props)) return '';
    return '<h3>Its languages</h3>' + choiceRow('halves', [['turn', 'One after the other'], ['side', ways.length > 2 ? 'Side by side' : 'Two at once'], ['under', ways.length > 2 ? 'One under the other' : 'Two at once']].filter(function (item) { return ways.indexOf(item[0]) !== -1; }), now || 'turn') +
      (now === 'side' && standsUnder(module.id) ? '<p class="easy-line easy-under">No room side by side: they stand under each other.</p>' : '') +
      (langs.length > 2 && now ? '<p class="easy-line easy-under">The first language stays. The others take turns beside it.</p>' : '');
  }
  function standsUnder(id) { const drawn = $('#studioCanvas .canvas-module[data-module-id="' + id + '"]'); return !!drawn && !!drawn.querySelector('.fx-text .ck-line-half,.fx-clockblock .ck-line-half,.fx-piece.is-only .ck-line-half'); }
  // (a time, a number and a city are no words: said once)
  function saysTwo(type, props) {
    const only = Schema.pieceOnly(props);
    if (!Schema.bothWays(type, props).length || type === 'clock' && props.showDate === false && props.showTime !== false || type === 'flight-table' && props.showTitle === false) return false;
    // (the title of the time there is its city, which is no word)
    if (type === 'flight-piece' && props.shows === 'localtime') return false;
    return type !== 'flight-piece' || props.shows === 'status' || isGateWord(props) || only === 'title' || only === 'under' || !only && (Render.pieceLabelled(props) || props.shows === 'weather');
  }
  // (the titles over the columns of a list take turns as its rows do, taken apart too)
  function isColumnTitle(module) { return module.type === 'text' && /__(?:col[a-z]+|gateword|weather)\d*$/.test(module.id || ''); }
  function isGateWord(props) { return Schema.GATE_FACTS.indexOf(props.shows) !== -1; }
  // The same for the whole screen in one press: every part that can, in every look.
  // (Of a status the words stand under each other, as on the boards, and so do long
  // words of staff.) What is no word is then always in the first language.
  function sayBoth(on) {
    documentModel.modules.forEach(function (module) {
      const ways = Schema.bothWays(module.type, module.props), only = Schema.pieceOnly(module.props);
      if (!ways.length || on && isColumnTitle(module)) return;
      const text = module.type === 'text' && module.props.text, long = text && typeof text === 'object' && Object.keys(text).some(function (lang) { const said = String(text[lang]).trim(); return said.length > 24 || /\n/.test(said); });
      if (!on) delete module.props.halves;
      else module.props.halves = ways.length === 2 ? ways[1] : long || module.type === 'flight-piece' && module.props.shows === 'status' && only !== 'title' ? 'under' : 'side';
      documentModel.scenes.forEach(function (scene) { const own = ((scene.overrides || {})[module.id] || {}).props; if (own) delete own.halves; });
    });
    renderCanvas(); renderEasyPanel();
    saveDraft(on ? 'The languages stand together now.' : 'The languages take turns again.');
  }
  // how the screen has it now: all together, all in turn, or '' (some of each)
  function saysBoth() {
    const words = documentModel.modules.filter(function (module) { return saysTwo(module.type, module.props) && !isColumnTitle(module); }), many = words.filter(function (module) { return Schema.bothOf(module.type, module.props, documentModel.family); }).length;
    return !words.length ? null : !many ? 'turn' : many === words.length ? 'side' : '';
  }

  // One fact of the flight of the screen: which flight that is, and its title
  function pieceControls(module) {
    const props = module.props, shows = props.shows, side = Schema.flightSide(documentModel.family, props);
    const both = documentModel.family === 'fids' && Schema.flightFacts('departures').indexOf(shows) !== -1 && Schema.flightFacts('arrivals').indexOf(shows) !== -1;
    const flight = documentModel.family === 'gids' ? 'Of the next flight at the gate of the TV.' : documentModel.family === 'bids' ? 'Of the flight at the belt of the TV.' : side === 'arrivals' ? 'Of the next flight that comes in.' : 'Of the next flight that leaves.';
    const title = shows === 'logo' || isGatePiece(module) ? '' : shows === 'localtime' ? 'The city above it' : 'Its title above it';
    // v24310 - the weather of the airport itself, where a screen is not about
    // one flight; and the place of the minutes, when there are none to count
    const here = shows === 'weather' && props.here === true, instead = shows === 'countdown' && documentModel.family === 'gids';
    // (one thing of it: which flight and which place are those of the piece it was)
    if (Schema.ofAPart(props)) return here ? '' : '<p class="easy-line">' + flight + '</p>' + (isGateFact(module) && (isStepPiece(module) || shows === 'todo' && Schema.pieceOnly(props) !== 'icon') ? '<p class="easy-line">' + (isStepPiece(module) && props.step === 'arrival' ? STEP_LANDS : PIECE_NOTES[shows]) + '</p>' : '') +
      (shows === 'todo' ? '<p class="easy-line">' + ALWAYS_SAYS + '</p>' : '');
    if (here) return whichWeather(true) + onOff('showLabel', title, Render.pieceLabelled(props));
    const plane = shows === 'aircraft' && documentModel.family === 'gids';
    const notes = (both ? [] : [flight]).concat(instead && props.instead === true ? 'It counts the last 99 minutes.' : plane && props.instead === true ? 'A plane we have no picture of shows its name alone.' : PIECE_NOTES[shows] || []);
    return (shows === 'weather' ? whichWeather(false) : '') + (both ? '<h3>Of which flight?</h3>' + choiceRow('direction', [['departures', 'Next to leave'], ['arrivals', 'Next to come in']], side) : '') +
      (notes.length ? '<p class="easy-line">' + notes.join(' ') + '</p>' : '') +
      (instead ? onOff('instead', 'With no minutes to count, say what to do now', props.instead === true) : '') +
      (plane ? onOff('instead', 'When we do not know the plane, say more about the flight', props.instead === true) : '') +
      (title ? onOff('showLabel', title, Render.pieceLabelled(props)) : '');
  }
  function whichWeather(here) { return documentModel.family === 'bids' ? '' : '<h3>The weather of which place?</h3>' + choiceRow('here', [['there', 'The city of the flight'], ['here', 'Here']], here ? 'here' : 'there'); }

  // ── THE PIECES OF A CHECK-IN SCREEN (v24287) ────────────────────────────
  // Each piece of the header and of the next flights on or off; the airline
  // and the flight number always stay. What is off gives its room to the rest.
  function headPieces(props) {
    // the counter numbers only where the screen has some to say
    const desks = Render.effectiveModules(documentModel, selectedScene).find(function (module) { return module.type === 'counter-status' && module.enabled !== false; });
    const numbers = !!props.counters || !!desks && Render.countersChosen(desks.props);
    return '<h3>Show</h3>' + onOff('showClock', 'Clock', props.showClock !== false) + onOff('showDate', 'Date', props.showDate !== false) +
      (numbers ? onOff('showCounters', 'Counter numbers', props.showCounters !== false) : '') + onOff('showTitle', 'The word Check-in', props.showTitle !== false) +
      '<p class="easy-line easy-under">The airline always stays.</p>';
  }
  // v24330 - the header when what was written on it is parts of their own: its
  // ground alone, and the tab and the bar that belong to it
  function bareLines(props) {
    return (airlineNow() ? '<h3>Show</h3>' + onOff('showTitle', 'The tab at its end', props.showTitle !== false) + onOff('headBar', 'The bar under it', props.showDate !== false) +
      (props.showTitle !== false ? '<h3>Side of the tab</h3>' + choiceRow('tabSide', [['left', 'Left'], ['right', 'Right']], props.tabSide === 'left' ? 'left' : 'right') : '') : '') +
      '<p class="easy-line easy-under">It keeps the colours of the airline, and its winter look.</p>';
  }
  // one thing of the header by itself
  function headControls(module) {
    const props = module.props, shows = Schema.headShows(props), full = Schema.fillsFull(module.type, props), heavy = shows === 'time' ? 900 : 700;
    const art = isHeadArt(module), button = function (what, label) { return '<button type="button" class="easy-button" data-easy="' + what + '">' + label + '</button>'; };
    return (shows === 'counters' ? '<p class="easy-line">The numbers come from the counters on this screen.</p>' : shows === 'airline' ? '<p class="easy-line">Pull a corner to make it larger.</p>' : '') +
      (shows === 'time' ? onOff('clock24', '24-hour clock in every language', props.clock24 === true) : '') +
      (shows === 'airline' ? '' : '<h3>Colour</h3>' + swatches('color', props.color || '') + (props.color ? '<div class="easy-row">' + button('usual-colour', 'The usual colour') + '</div>' : '')) + behindControl(module) +
      (art ? '' : '<h3>Size</h3>' + (full ? '' : '<div class="easy-row">' + button('smaller', 'Smaller') + button('bigger', 'Bigger') + '</div>') + onOff('fitFull', 'Fill its box', full) +
        '<h3>Thickness</h3>' + choiceRow('weight', [['400', 'Thin'], ['700', 'Normal'], ['900', 'Bold']], nearest([400, 700, 900], Number(props.weight) || heavy))) +
      (!art && shows !== 'time' && checkinPair(documentModel).length > 1 ? '<h3>Its two languages</h3>' + choiceRow('halves', [['fits', 'As it fits'], ['side', 'Side by side'], ['under', 'One under the other']], props.halves || 'fits') : '') +
      '<h3>Line up</h3>' + choiceRow('align', [['left', 'Left'], ['center', 'Middle'], ['right', 'Right']], props.align === 'center' || props.align === 'right' ? props.align : 'left');
  }
  const FLIGHT_PIECES = [['time', 'Time'], ['destination', 'City'], ['gate', 'Gate'], ['status', 'Status']];
  function flightPieces(props) {
    const shown = Schema.checkinColumns(props), boxes = props.view === 'boxes';
    return '<h3>Flights as</h3>' + choiceRow('view', [['rows', 'Rows'], ['boxes', 'Boxes']], boxes ? 'boxes' : 'rows') +
      '<h3>Show</h3>' + FLIGHT_PIECES.map(function (item) { return onOff('col-' + item[0], item[1], shown[item[0]]); }).join('') +
      onOff('col-heads', boxes ? 'The word Gate' : 'Column titles', shown.heads) +
      '<p class="easy-line easy-under">The airline and the flight number always stay.</p>';
  }
  // A piece of the next flights on or off (props.columns, false is off). In
  // another look all five are written, so a piece can come back there too.
  function setColumn(module, key, on) {
    const usual = Schema.checkinColumns(module.props), now = Schema.checkinColumns((effectiveModuleById(module.id) || module).props);
    now[key] = on;
    if (overrideTargetScene()) {
      const same = Schema.CHECKIN_COLUMNS.every(function (name) { return now[name] === usual[name]; });
      commitProp(module, 'columns', same ? null : now);
      return;
    }
    const off = {};
    Schema.CHECKIN_COLUMNS.forEach(function (name) { if (!now[name]) off[name] = false; });
    commitProp(module, 'columns', Object.keys(off).length ? off : null);
  }

  // ── THE WHOLE CHECK-IN SCREEN (v24287) ──────────────────────────────────
  // Its layout, its corners, its letters and its colours: the same in every
  // look, kept on its canvas (studio-schema.js CHECKIN_LOOK).
  // the typefaces of the boards, each in its own letters, and the cuts of the
  // one that is chosen (''/none: that of the airport)
  function typefaces(name, chosen) {
    const letters = Boards.LETTERS, group = letters.find(function (item) { return item.cuts.some(function (cut) { return cut[0] === chosen; }); });
    return '<div class="board-letters">' + (chosen === Schema.OLDER_LETTERS ? '<button type="button" data-' + name + '="' + chosen + '" aria-pressed="true">As it was</button>' : '') + '<button type="button" data-' + name + '="" aria-pressed="' + (!group && !chosen) + '">The airport’s</button>' + letters.map(function (item) {
      return '<button type="button" data-' + name + '="' + item.cuts[0][0] + '" aria-pressed="' + (item === group) + '" style="font-family:\'' + item.face + '\',sans-serif">' + item.label + '</button>';
    }).join('') + '</div>' + (group && group.cuts.length > 1 ? '<h3>' + (group.wide ? 'How wide' : 'How heavy') + '</h3><div class="board-cuts">' + group.cuts.map(function (cut) {
      return '<button type="button" data-' + name + '="' + cut[0] + '" aria-pressed="' + (cut[0] === chosen) + '" style="font-family:\'' + cut[2] + '\',sans-serif">' + cut[1] + '</button>';
    }).join('') + '</div>' : '');
  }
  const LAYOUTS = [['flights-top', 'Flights on top'], ['counters-top', 'Counters on top'], ['side', 'Side by side']];
  function checkinLookControls() {
    const look = Schema.checkinLook(documentModel.canvas), lettersHTML = typefaces('ck-font', look.font);
    const theirs = airlineNow() ? 'The airline’s' : 'The airport’s';
    const paint = look.paint;
    const colours = choiceRow('paintWay', [['theirs', theirs], ['own', 'My own']], paint ? 'own' : 'theirs') + (paint ? '<h3>Header band</h3>' + swatches('paint-band', paint.band) + '<h3>Rows</h3>' + swatches('paint-rows', paint.rows) +
      '<h3>Words in the rows</h3>' + swatches('paint-words', paint.words) + (Render.checkinWordsRead(paint) ? '' : '<p class="easy-line easy-under">Hard to read on these rows. The TV shows them in black or white.</p>') : '');
    return '<h3>Layout</h3>' + choiceRow('arrange', LAYOUTS, look.arrange) + '<h3>Corners</h3>' + choiceRow('corners', [['round', 'Rounded'], ['square', 'Square']], look.corners) +
      fold('ck-letters', 'Letters', lettersHTML) + fold('ck-colours', 'Colours', colours);
  }
  // Each part where the layout puts it; what staff added finds room in it
  // again, in the usual look and in every other look it stands in. The number
  // of parts that found none: they stay where they were, to be moved or hidden.
  function arrangeScreen(value) {
    const canvas = documentModel.canvas;
    if (value === 'flights-top') delete canvas.arrange; else canvas.arrange = value;
    const put = {}, made = {}, extra = {}, has = function (types) { return documentModel.modules.some(function (module) { return types.indexOf(module.type) !== -1; }); };
    // (v24331: the message at the foot of the screen, taken apart, stays there)
    // (however wide and high it is there: what stands over it ends above it)
    const foot = documentModel.modules.filter(function (module) { const at = module.layout; return module.type === 'box' && module.enabled !== false && module.props.fillFrom === Schema.CARD_COLOUR && at.y > 66 && at.y + at.h / 2 > 80; });
    const above = function (spot) {
      foot.forEach(function (card) { const room = card.layout.y - 2 - spot.y; if (spot.y < 66 && room >= 12 && spot.y + spot.h > card.layout.y - 1.95 && spot.x < card.layout.x + card.layout.w && card.layout.x < spot.x + spot.w) spot.h = Math.round(room * 100) / 100; });
      return spot;
    };
    const stays = foot.length ? documentModel.modules.filter(function (module) { return foot.some(function (card) { return card === module || madeWith(card, module) && boxesMeet(card.layout, module.layout); }); }) : [];
    // v24310 - on a screen with no counters the steps of check-in have their
    // place, down to the foot where no message stands there
    const spotOf = function (type) {
      if (type !== 'checkin-steps' || has(['counter-status'])) { const own = Schema.checkinSpot(value, type); return own && above(own); }
      const spot = above(Schema.checkinSpot(value, 'counter-status'));
      if (spot.w >= 85 && spot.y > 50 && !foot.length && !has(['queue-guidance', 'passenger-message'])) spot.h = 97 - spot.y;
      return spot;
    };
    // (v24330: two signs of counters share the place of the one, each with room for its counters)
    const signs = documentModel.modules.filter(function (module) { return module.type === 'counter-status' && module.enabled !== false; }).sort(function (a, b) { return countersOf(a.props).from - countersOf(b.props).from; });
    const shareOf = function (spot, index) {
      const way = spot.w * canvas.width >= spot.h * canvas.height ? ['x', 'w'] : ['y', 'h'], out = Object.assign({}, spot);
      const many = signs.map(function (module) { const range = countersOf(module.props); return range.to - range.from + 1; }), all = many.reduce(function (sum, count) { return sum + count; }, 0);
      const each = (spot[way[1]] - 2 * (signs.length - 1)) / all, before = many.slice(0, index).reduce(function (sum, count) { return sum + count; }, 0);
      out[way[0]] = spot[way[0]] + before * each + 2 * index; out[way[1]] = many[index] * each;
      return tidyBox(out);
    };
    // (v24330: what is on the picture first, and a header in pieces goes as one:
    // what stands on it goes along, and is as large on it as it was)
    const shown = onPicture(documentModel.modules), all = shown.concat(documentModel.modules.filter(function (module) { return shown.indexOf(module) === -1; }));
    const head = all.find(function (module) { return module.type === 'airline-brand'; }), along = head && isBareHeader(head) ? thingsOn(head) : [], stood = {};
    if (along.length) looksAll().forEach(function (look) { stood[look] = partIn(look, head.id).layout; });
    // (v24331: and so do the steps of check-in, one group of them)
    const step = all.find(function (module) { return isDeskPiece(module) && Schema.readsOf(module) && module.enabled !== false; }), steps = step && !documentModel.modules.some(function (module) { return module.type === 'checkin-steps' && !isDeskPiece(module) && module.enabled !== false; }) && spotOf('checkin-steps') ? all.filter(function (module) { return module === step || madeWith(step, module); }) : [];
    if (steps.length && stepsAgain(steps, spotOf('checkin-steps'))) { put['checkin-steps'] = true; steps.forEach(function (module) { made[module.id] = true; }); }
    all.forEach(function (module) {
      if (made[module.id]) return;
      if (stays.indexOf(module) !== -1) { made[module.id] = true; return; }
      if (along.indexOf(module) !== -1) { goesAlong(module, stood, spotOf(head.type)); return; }
      const among = signs.length > 1 ? signs.indexOf(module) : -1, whole = spotOf(module.type), spot = among === -1 ? whole : shareOf(whole, among);
      if (!spot || put[module.type] && among === -1) { extra[module.id] = true; return; }
      put[module.type] = true;
      made[module.id] = true;
      module.layout = spot;
      // a place it had in a look is of the layout before
      (documentModel.scenes || []).forEach(function (scene) {
        const entry = scene.overrides && scene.overrides[module.id];
        if (!entry || !entry.layout) return;
        delete entry.layout;
        if (!Object.keys(entry).length) delete scene.overrides[module.id];
      });
    });
    const lost = {};
    const looks = ['default'].concat((documentModel.scenes || []).map(function (scene) { return scene.id; }).filter(function (id) { return id !== 'default'; }));
    looks.forEach(function (id) { inLook(id, function () { roomAgain(made, extra, lost); }); });
    return Object.keys(lost).length;
  }
  // v24331 - THE STEPS OF CHECK-IN IN PIECES, in another place of the screen: each
  // goes where the whole part would have it there, in letters as large. The arrows
  // are there while the steps stand side by side.
  const DESK_ROLES = { stepOnline: 'online', stepBags: 'bags', stepSecurity: 'security' };
  const DESK_ENDS = { icon: '', value: '-words', under: '-when', line: '-next' };
  function stepsAgain(its, to) {
    const keys = Object.keys(DESK_ROLES), desk = its.filter(isDeskPiece), own = function (part) { return keys.find(function (key) { return part.props[key] !== false; }); };
    const props = Object.assign({}, desk[0].props);
    ['only', 'size', 'weight', 'stand', 'color', 'reads'].forEach(function (key) { delete props[key]; });
    keys.forEach(function (key) { props[key] = desk.some(function (part) { return own(part) === key; }); });
    const whole = { id: 'steps-again', type: 'checkin-steps', enabled: true, order: 0, props: props, layout: to };
    const planIn = function (place) { const one = Object.assign({}, whole, { layout: place }); return Apart.plan(Object.assign({}, documentModel, { scenes: [], modules: documentModel.modules.filter(function (part) { return its.indexOf(part) === -1; }).concat(one) }), one.id, function () { return [Object.assign(renderContext({ scene: 'default' }), { forPieces: true })]; }, document); };
    const plan = planIn(to);
    if (!plan) return false;
    // (an arrow that is hidden where the steps would have one: staff did that)
    const arrow = function (part) { return Schema.pieceOnly(part.props) === 'line'; }, was = its.some(function (part) { return arrow(part) && part.enabled === false; }) ? planIn((its.find(function (part) { return part.type === 'box'; }) || { layout: rowOf(its) }).layout) : null;
    its.forEach(function (part) {
      const only = Schema.pieceOnly(part.props), now = laidPiece(plan, part.type === 'box' ? 'box' : DESK_ROLES[own(part)] + DESK_ENDS[only], 'default'), ways = now ? ['size', 'stand'].filter(function (key) { return now.props[key] !== undefined; }) : [];
      if (only === 'line') part.enabled = !!now && !(part.enabled === false && was && laidPiece(was, DESK_ROLES[own(part)] + DESK_ENDS.line, 'default'));
      if (!now) return;
      part.layout = now.layout;
      ways.forEach(function (key) { part.props[key] = now.props[key]; });
      (documentModel.scenes || []).forEach(function (scene) {
        const entry = scene.overrides && scene.overrides[part.id];
        if (!entry) return;
        delete entry.layout;
        if (entry.props) { ways.forEach(function (key) { delete entry.props[key]; }); if (!Object.keys(entry.props).length) delete entry.props; }
        if (!Object.keys(entry).length) delete scene.overrides[part.id];
      });
    });
    return true;
  }
  function goesAlong(part, stood, to) {
    const looks = looksAll(), own = looks.map(function (look) {
      const its = partIn(look, part.id), from = stood[look], x = its.layout.x + its.layout.w / 2, y = its.layout.y + its.layout.h / 2;
      if (x < from.x || x > from.x + from.w || y < from.y || y > from.y + from.h) return { layout: its.layout, more: {} };
      const by = Math.min(to.w / from.w, to.h / from.h), more = Math.abs(by - 1) < 0.004 ? {} : carried(its, { by: by, x: 0, y: 0, dx: 0, dy: 0 });
      return { layout: nearBox(from, to, 0.05) ? its.layout : onto(its.layout, from, to), more: { size: more.size, radius: more.radius, frame: more.frame } };
    });
    looks.forEach(function (look, index) {
      const its = own[index], usual = own[0];
      inLook(look, function () {
        if (index && nearBox(its.layout, usual.layout, 0.05)) { if (((overrideTargetScene().overrides || {})[part.id] || {}).layout) { delete overrideEntry(part.id).layout; if (!Object.keys(overrideEntry(part.id)).length) clearOverride(part.id); } }
        else commitLayout(part, its.layout);
        ['size', 'radius', 'frame'].forEach(function (key) { if (its.more[key] !== undefined && !(index && JSON.stringify(its.more[key]) === JSON.stringify(usual.more[key]))) commitProp(part, key, its.more[key]); });
      });
    });
  }
  // In the look that is being changed: what staff added and the new places
  // stand over gets a place again, the upper ones first. Each is placed among
  // the parts in their new places and the ones placed before it; one that
  // finds no room stays out of the way of the next (lost: by id).
  function roomAgain(made, extra, lost) {
    const over = function (module) { return onPicture(placed()).some(function (other) { return made[other.id] && other.type !== 'airline-brand' && boxesMeet(other.layout, module.layout); }); };
    const waiting = onPicture(placed()).filter(function (module) { return extra[module.id] && over(module); })
      .sort(function (a, b) { return a.layout.y - b.layout.y || a.layout.x - b.layout.x; }).map(function (module) { return module.id; });
    const away = waiting.slice();
    waiting.forEach(function (id) {
      const room = checkinRoom(placed().filter(function (other) { return away.indexOf(other.id) === -1; }), moduleById(id).type);
      if (!room) { lost[id] = true; return; }
      moveAll(room.moves.concat([[moduleById(id), room.layout]]));
      away.splice(away.indexOf(id), 1);
    });
  }
  function setPaint(key, value) {
    const canvas = documentModel.canvas;
    canvas.paint = Object.assign({}, Schema.checkinLook(canvas).paint || Render.checkinColours(documentModel, renderContext()));
    canvas.paint[key] = String(value).toLowerCase();
  }

  // The numbers, for when dragging is not exact enough: the pixels of the
  // screen, and the finish of a picture, a box, the words or a clock.
  const PLACE = [['x', 'Left'], ['y', 'Top'], ['w', 'Width'], ['h', 'Height']];
  function exactControls(module) {
    const type = module.type, props = module.props;
    const slide = function (name, label, least, most, value, unit) {
      return '<label class="easy-field"><span>' + label + '</span><input type="range" data-slide="' + name + '" min="' + least + '" max="' + most + '" step="1" value="' + value + '" aria-valuetext="' + value + unit + '"></label>';
    };
    const number = function (value, usual) { return value == null || value === '' || !Number.isFinite(Number(value)) ? usual : Number(value); };
    return '<div class="easy-two">' + PLACE.map(function (item) {
      return '<label class="easy-field"><span>' + item[1] + '</span><input type="number" inputmode="numeric" data-place="' + item[0] + '" value="' + placeNumber(item[0], module.layout) + '"></label>';
    }).join('') + '</div><p class="easy-line easy-under">In pixels. The screen is ' + documentModel.canvas.width + ' wide and ' + documentModel.canvas.height + ' high.</p>' +
      onOff('edge', 'May touch the edge of the screen', !moduleKeepsSafe(moduleById(module.id) || module)) +
      (type === 'box' || type === 'image' || type === 'city-photo' || type === 'earth-map' ? slide('radius', 'Round corners', 0, 20, number(props.radius, 0), '') + slide('opacity', 'See-through', 0, 95, 100 - number(props.opacity, 100), ' percent') : '') +
      (type === 'box' ? slide('skew', 'Slant', -45, 45, Math.round(number(props.skew, 0)), ' degrees') : '');
  }
  function placeNumber(key, layout) { return pxFromPercent(layout[key], key === 'x' || key === 'w' ? 'x' : 'y'); }
  // the numbers follow the hand on the picture
  function showPlace(layout) {
    $$('#easyPanel [data-place]').forEach(function (input) { input.value = placeNumber(input.dataset.place, layout); });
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
    const module = selectedModule(), section = choosing || module ? null : sectionNow(), many = choosing ? null : severalNow(), picked = module || section || many || choosing;
    const line = choosing ? null : rowNow();
    if (listed !== selectedModuleId) listed = '';
    const key = (choosing ? 'choosing' : picked ? selectedModuleId : '') + (many ? several.join(',') : '') + (line ? ':row-' + rowOpen.part : '') + '|' + selectedScene;
    // someone is typing in it: what they type is on the picture already
    if (!always && box.dataset.module === key && box.contains(document.activeElement) && isField(document.activeElement)) return;
    // drawn again, the number being changed keeps the hand
    const hand = box.dataset.module === key && box.contains(document.activeElement) ? ['[data-counter-from]', '[data-counter-to]'].find(function (name) { return document.activeElement.matches(name); }) : '';
    if (box.dataset.module && box.dataset.module.split('|')[0] !== key.split('|')[0]) foldsOpen = foldsOpen.all ? { all: true } : {};
    box.dataset.module = key;
    box.dataset.turn = (Number(box.dataset.turn) || 0) + 1;
    box.dataset.pair = !picked && documentModel.family === 'checkin' ? checkinPair(documentModel).join() : '';
    const hidden = picked ? [] : hiddenParts();
    box.innerHTML = '<div class="easy-panel-main">' + (choosing ? choosingPanel() : line ? rowPanel(line) : module ? partPanel(module) : section ? sectionPanel(section) : many ? severalPanel(many) : screenPanel(hidden)) + '</div>';
    if (!picked) $$('.easy-cut .scene-thumb', box).forEach(function (thumb) { Render.fitText(thumb); });
    bindEasyPanel(module, hidden);
    const held = hand && $(hand, box);
    if (held) { held.focus(); held.select(); }
    sayRow();
  }

  // v24324 - DRAWN AGAIN UNDER THE HAND OF WHO TYPES IN IT: the cursor stays in
  // its field, where it was. Not while a letter is being made of several keys,
  // nor over a number that is not kept yet: then as soon as it is.
  let panelWaits = false, typedNumber = null, makingLetter = false;
  function panelAgain() {
    const box = $('#easyPanel'), field = document.activeElement;
    panelWaits = false;
    if (!box.contains(field) || !isField(field)) { renderEasyPanel(true); return; }
    if (makingLetter || typedNumber === field) { panelWaits = true; return; }
    const same = field.tagName + Array.from(field.attributes).filter(function (one) { return one.name.indexOf('data-') === 0 && one.name !== 'data-been'; }).map(function (one) { return '[' + one.name + '="' + CSS.escape(one.value) + '"]'; }).join('');
    const number = field.type === 'number', which = $$(same, box).indexOf(field);
    // (a field of numbers does not tell where its cursor is: at the end)
    const from = number ? field.value.length : field.selectionStart, to = number ? from : field.selectionEnd;
    renderEasyPanel(true);
    const again = $$(same, box)[which];
    if (!again) return;
    again.focus({ preventScroll: true });
    if (number) again.type = 'text';
    if (typeof again.setSelectionRange === 'function' && from !== null) again.setSelectionRange(from, to);
    if (number) again.type = 'number';
  }
  function panelIfWaiting() { if (panelWaits) handFree().then(function () { if (panelWaits) panelAgain(); }); }

  // one part that is picked
  function drawnPart(id) { return $$('#studioCanvas [data-module-id]').find(function (node) { return node.dataset.moduleId === id; }) || null; }
  function apartLine(now) { return (!Schema.rowAlways(now.type).length || isLater(now) || mayOwnRow(now)) && Apart.can(now, documentModel.family, drawnPart(now.id)) ? '<div class="easy-row easy-apart"><button type="button" class="easy-button" data-easy="pieces">Take it apart</button><span class="easy-line">Each piece becomes its own part, where it is now.</span></div>' : ''; }
  function partPanel(module) {
    const look = overrideTargetScene(), now = look ? effectiveModuleById(module.id) || module : module;
    const born = look && module.enabled === false;
    const button = function (what, label, bad) { return '<button type="button" class="easy-button' + (bad ? ' easy-bad' : '') + '" data-easy="' + what + '">' + label + '</button>'; };
    return '<button type="button" class="easy-link board-up" data-easy="up">← All parts</button><h2>' + escapeHTML(partName(now)) + '</h2>' +
      (look ? '<p class="easy-in-look">What you change here is only in “' + escapeHTML(lookName(look)) + '”.' + (!born && moduleOverride(module.id) ? ' <button type="button" class="easy-link" data-easy="as-usual">Same as the usual look</button>' : '') + '</p>' : '') +
      // (v24323: at the top, where it is seen: staff look here for what is inside a part)
      '<div data-apart>' + apartLine(now) + '</div>' + togetherLine(module) +
      partControls(now) +
      // (v24287: the header and the counters can be hidden too; their room goes to the rest)
      '<div class="easy-row">' + button('take', 'Copy to another screen') + '</div>' +
      '<div class="easy-row easy-part-foot">' + button('copy', 'Copy') + button('hide', 'Hide') + (!look || born ? button('delete', 'Delete', true) : '') + '</div>';
  }

  // v24324 - EVERYTHING ON THE SCREEN, AS A LIST, the one in front first: what
  // lies under another part is picked here. Things kept together are one line,
  // with their own under it. (module: a line of its own, { section } the other)
  function partLines(parts, grouped) {
    const shownOnce = [], first = inOrder(parts).reverse();
    const line = function (key, name, says, inside) { return '<button type="button" data-line="' + escapeHTML(key) + '"' + (inside ? ' class="is-inside"' : '') + '><strong>' + escapeHTML(name) + '</strong>' + says + '</button>'; };
    const one = function (part, inside) { return line(part.id, partName(part), lineSays(part), inside); };
    return '<div class="board-list easy-lines">' + first.map(function (part) {
      const section = grouped && part.section ? sectionById(part.section) : null;
      const its = section ? first.filter(function (other) { return other.section === section.id; }) : [];
      // (one that is left alone of it is a part as any other)
      if (its.length < 2) return one(part);
      if (shownOnce.indexOf(section.id) !== -1) return '';
      shownOnce.push(section.id);
      return line(SECTION_KEY + section.id, section.name, '<span>' + its.length + ' together</span>') + its.map(function (other) { return one(other, true); }).join('');
    }).join('') + '</div>';
  }
  // what tells it from another one of that name: its words, or its colour
  function lineSays(part) {
    const props = part.props || {}, behind = Schema.behindOf(part.type, props), words = ['text', 'headline', 'title', 'ticker'].map(function (key) { return props[key] ? String(Render.wordsFor(props[key], { language: previewLanguage, languages: [previewLanguage] }) || '').trim() : ''; }).find(Boolean);
    if (part.type === 'box') return behind && behind.picture ? '<span>Picture</span>' : Schema.wearsTheirs(props) ? '<span>The airline’s colour</span>' : '<i style="background:' + (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(props.fill || '') ? props.fill : '#f9c20b') + '"></i>';
    // (what is put in live is said by its name, and the number of a page is called that already)
    const said = !words || Render.saysPageAlone(part) ? '' : words.replace(/\{[a-z.]+\}/g, function (live) { return (LIVE_OUT.concat(LIVE_IN, LIVE_HERE).find(function (one) { return one[0] === live; }) || ['', ''])[1]; }).trim();
    return said && part.type !== 'flight-piece' ? '<span>' + escapeHTML(said.slice(0, 40)) + '</span>' : '';
  }
  function everything() {
    const parts = onPicture(Render.effectiveModules(documentModel, selectedScene));
    return parts.length ? fold('all', 'What is on this screen', partLines(parts, true)) : '';
  }
  // the others where it was pressed, or else in its middle
  function samePlace(module) {
    const at = pressedAt && holdsSpot(module.layout, pressedAt) ? pressedAt : { x: module.layout.x + module.layout.w / 2, y: module.layout.y + module.layout.h / 2 };
    return onPicture(Render.effectiveModules(documentModel, selectedScene)).filter(function (part) { return part.id !== module.id && holdsSpot(part.layout, at); });
  }
  // a thin line round it on the picture, while its line is under the pointer
  // (drawn again with the picture, which changes by itself: a clock, a language)
  let pointed = '';
  function pointTo(key) {
    pointed = key;
    $$('#studioCanvas .is-pointed').forEach(function (mark) { mark.remove(); });
    const section = key.indexOf(SECTION_KEY) === 0 ? key.slice(SECTION_KEY.length) : '';
    (!key ? [] : section ? partsOf(section) : [effectiveModuleById(key)]).filter(Boolean).forEach(function (part) {
      const there = $('#studioCanvas .canvas-module[data-module-id="' + part.id + '"]'), mark = there && document.createElement('i');
      if (!mark) return;
      mark.className = 'cm-mark is-pointed';
      Object.assign(mark.style, { left: part.layout.x + '%', top: part.layout.y + '%', width: part.layout.w + '%', height: part.layout.h + '%' });
      there.parentNode.appendChild(mark);
    });
  }

  function pasteLine() {
    const kept = copiedNow();
    return kept ? '<div class="easy-row"><button type="button" class="easy-button" data-easy="paste">Paste ' + (kept.modules.length > 1 ? 'the ' + kept.modules.length + ' things you copied' : 'the thing you copied') + '</button></div>' : '';
  }
  // the whole screen: nothing is picked
  function screenPanel(hidden) {
    const canvas = documentModel.canvas, look = overrideTargetScene(), desk = documentModel.family === 'checkin';
    const theirs = canvas.backgroundFrom === Schema.AIRLINE_COLOUR && Schema.followsOneFlight(documentModel.family);
    return (look ? '<p class="easy-in-look">You are changing “' + escapeHTML(lookName(look)) + '”. ' + escapeHTML(lookWhen(look)) + '. The usual look stays as it is.</p>' : '') +
      '<p class="easy-lead">Click anything on the picture to change it.</p>' + (documentModel.modules.length > 2 ? '<p class="easy-line">Draw a frame round things to pick several.</p>' : '') + everything() +
      (desk ? checkinList() + (look ? '' : pairControls() + checkinLookControls()) : '') + (look ? '' : turnsControl()) +
      (!look && documentModel.family === 'gids' && Schema.madeFromEmpty(documentModel) && !documentModel.modules.length ? '<h3>Start</h3><p class="easy-line">The usual things of a gate, each in its place. Then change what you want.</p><div class="easy-row"><button type="button" class="easy-button" data-easy="gate-start">Put them on</button></div>' : '') +
      '<h3>Add</h3>' + pasteLine() + addList() + keptList() +
      (Render.saysAlways(documentModel) ? '<p class="easy-line">A final call, a cancelled flight and a gate change always show.</p>' : '') +
      (hidden.length ? '<h3>Not on the picture</h3><div class="easy-hidden">' + hidden.map(function (part, index) { return '<div><span>' + escapeHTML(part.name) + '</span><button type="button" class="easy-link" data-show-part="' + index + '">Show</button></div>'; }).join('') + '</div>' : '') +
      // one background, one logo and the same languages in every look
      (look ? '' : shapeControl() + '<h3>Background</h3>' + swatches('background', theirs ? '' : canvas.background) + airlineChoice('background', theirs) + '<div class="easy-row"><button type="button" class="easy-button" data-easy="back-picture">' + (canvas.backgroundImage ? 'Change the picture' : 'Choose a picture') + '</button>' +
        (canvas.backgroundImage || canvas.background || theirs ? '<button type="button" class="easy-button" data-easy="no-back">Take it off</button>' : '') + '</div>' +
        (canvas.backgroundImage ? darkerRow('back-shade', DARKER, Schema.shadeOf(canvas.backgroundShade)) + focusRow('back-focus', keptFocus(canvas.backgroundFocus)) : '') +
        (documentModel.modules.some(function (item) { return item.type === 'airport-header'; }) ? logoControl() : '')) +
      fold('looks', 'Another look at certain times', looksControl());
  }

  // The emergency screen, and an empty screen from before v24307: words,
  // pictures, clocks and colour boxes on a screen of no flight. It keeps the
  // four things it always took: a flight list put on the emergency screen
  // stood over "Follow staff instructions".
  function wordsOnly(doc) {
    return doc.family === 'fids' && !Schema.madeFromEmpty(doc) && !Boards.isBoard(doc) && doc.modules.every(function (module) { return ['text', 'image', 'clock', 'box'].indexOf(module.type) !== -1; });
  }
  // WHAT CAN BE PUT ON THE SCREEN. A check-in screen has parts of its own, and
  // takes the four things of staff; the others are built from the pieces of
  // their flight, lists, pictures and words (v24307).
  function addList() {
    const family = documentModel.family, own = wordsOnly(documentModel) ? null : Schema.OPEN_PARTS[family];
    const button = function (item) { return '<button type="button" class="easy-button" data-easy-add="' + item[0] + '"' + (item[2] ? ' data-shows="' + item[2] + '"' : '') + '>' + item[1] + '</button>'; };
    const some = function (items) { return '<div class="easy-add">' + items.map(button).join('') + '</div>'; };
    const four = [['text', 'Words'], ['image', 'Picture'], ['clock', 'Clock'], ['box', 'Colour box']];
    if (!own) return some(four);
    const ofSide = function (side, fact) { return Schema.flightFacts(side, family).indexOf(fact) !== -1; };
    const facts = Schema.FLIGHT_FACTS.filter(function (fact) { return family === 'fids' ? ofSide('departures', fact) || ofSide('arrivals', fact) : ofSide(Schema.flightSide(family), fact); });
    const piece = function (fact) { return ['flight-piece', PIECE_NAMES[fact], fact]; }, there = ['weather', 'localtime'];
    const lists = [['flight-table', family === 'gids' ? 'Flights of the gate' : 'Flight list'], ['claim-table', 'Baggage list']].filter(function (item) { return own.indexOf(item[0]) !== -1 || Schema.MODULE_REGISTRY[family].some(function (part) { return part.type === item[0]; }); });
    const group = function (name, items) { return '<div class="easy-add-group"><h4>' + name + '</h4>' + some(items) + '</div>'; };
    // v24308 - the logos stand together: the airport, the airline of the
    // flight where the screen has one, and the company of the screens
    const logos = group('Logos', [['logo', 'Airport logo', 'airport']].concat(own.indexOf('flight-piece') !== -1 ? [piece('logo')] : [], [['logo', 'Your logo', 'own'], ['logo', 'Another logo', 'other']]));
    if (family === 'checkin') return some(four.concat([['sign', PLAIN_NAMES.sign], ['checkin-steps', PLAIN_NAMES['checkin-steps']]])) + logos + group('Header', Schema.HEAD_FACTS.map(function (fact) { return ['head-piece', HEAD_NAMES[fact], fact]; }));
    return group('Flight', facts.filter(function (fact) { return fact !== 'logo' && there.indexOf(fact) === -1; }).map(piece)) + logos +
      group('Lists', family === 'bids' ? lists.reverse() : family === 'gids' ? lists.concat([['flight-table', LATER, 'later']]) : lists) +
      group('Pictures and words', [['text', 'Words'], ['text', 'Moving words', 'moving'], ['image', 'Picture'], ['city-photo', 'City photo'], ['earth-map', PLAIN_NAMES['earth-map']], ['advertisement', 'Adverts in turn'], ['box', 'Colour box'], ['box', 'Line', 'line'], ['sign', PLAIN_NAMES.sign]].concat(own.indexOf('checkin-steps') !== -1 ? [['checkin-steps', PLAIN_NAMES['checkin-steps']]] : [])) +
      group('Time and weather', [['clock', 'Clock']].concat(facts.filter(function (fact) { return there.indexOf(fact) !== -1; }).map(piece),
        // (v24335: no flight to ask about where it goes: the weather of the airport)
        family === 'bids' ? [['flight-piece', 'Weather here', 'here']] : []));
  }

  // how long each language stays, where the TV shows them in turn
  function turnsControl() {
    const turns = turnsOf(documentModel), desk = documentModel.family === 'checkin';
    if (turns.length < 2) return '';
    const both = desk ? null : saysBoth(), langs = Render.languagesOf(documentModel), names = escapeHTML(languageNames(langs));
    return (desk ? '' : '<h3>Languages</h3><p class="easy-line">' + names + (both === null ? ' take turns.' : '.') + '</p>' + (both === null ? '' : choiceRow('both', [['turn', 'They take turns'], ['side', langs.length > 2 ? 'Two at once' : 'Both at once']], both))) +
      '<label class="easy-field easy-seconds"><span>' + (desk ? 'Seconds for each two languages' : 'Seconds in each language') + '</span><input type="number" inputmode="numeric" min="4" max="60" data-seconds value="' + (Number(documentModel.languages.rotationSeconds) || 12) + '"></label>';
  }

  function looksControl() {
    const looks = looksOf(documentModel);
    const link = function (what, label, id) { return '<button type="button" class="easy-link" data-look-do="' + what + '" data-look="' + escapeHTML(id) + '">' + label + '</button>'; };
    return (looks.length ? '<ul class="easy-looks">' + looks.map(function (look, index) {
      return '<li' + (look.id === selectedScene ? ' class="is-picked"' : '') + '><strong>' + escapeHTML(lookName(look)) + '</strong><small>' + escapeHTML(lookWhen(look)) + '</small><div class="easy-row">' +
        link('change', 'Change', look.id) + link('delete', 'Delete', look.id) + (index < looks.length - 1 ? link('lower', 'Put it lower', look.id) : '') + '</div></li>';
    }).join('') + '</ul>' + (looks.length > 1 ? '<p class="easy-line easy-under">Two at the same time: lower in the list wins.</p>' : '') : '<p class="easy-line">Other words or pictures at night, or while a flight is late. The TV changes by itself.</p>') +
      '<div class="easy-row"><button type="button" class="easy-button" data-look-do="add">Add one</button></div>';
  }

  function bindEasyPanel(module, hidden) {
    const box = $('#easyPanel');
    const on = function (selector, what, run) { $$(selector, box).forEach(function (node) { node.addEventListener(what, function () { run(node); }); }); };
    const shown = function (message) { renderCanvas(); renderEasyPanel(true); saveDraft(message); };
    const again = function (selector) { const node = $(selector, box); if (node) node.focus(); };
    // the part as it is in the look that is being changed
    const now = function () { return effectiveModuleById(module.id) || module; };
    on('details[data-fold]', 'toggle', function (node) { foldsOpen[node.dataset.fold] = node.open; if (node.open) $$('.easy-cut .scene-thumb', node).forEach(function (thumb) { Render.fitText(thumb); }); });
    on('[data-together]', 'click', function (button) { together(button.dataset.together, module); });
    on('[data-many]', 'click', function (button) { many(button.dataset.many); });
    on('[data-line]', 'click', function (button) { pointTo(''); listed = button.dataset.line; selectModule(listed); });
    ['pointerenter', 'focus'].forEach(function (what) { on('[data-line]', what, function (button) { pointTo(button.dataset.line); }); });
    ['pointerleave', 'blur'].forEach(function (what) { on('[data-line]', what, function () { pointTo(''); }); });
    on('[data-kept]', 'click', function (button) { addKept(button.dataset.kept); });
    on('[data-kept-more]', 'click', function (button) { keptWindow('sections', button.dataset.keptMore); });
    const typed = function (key, words) {
      commitProp(module, key, words);
      renderCanvas();
      // every line: what an empty one shows can depend on the other
      const at = now();
      $$('[data-langs]', box).forEach(function (line) {
        const word = line.dataset.langs;
        line.textContent = languageLine(at, word);
        line.classList.toggle('is-short', !!at.props[word] && languagesLeft(at.props[word]).length > 0);
      });
      $('[data-easy-nine="' + key + '"]', box).hidden = !at.props[key];
      // (with its first words an advert can be taken apart)
      const apart = $('[data-apart]', box), line = apartLine(at);
      if (apart && !line !== !apart.innerHTML) {
        apart.innerHTML = line;
        if (line) $('button', apart).addEventListener('click', function () { intoPieces(module); });
      }
      keepSoon();
    };
    on('[data-easy-word]', 'input', function (field) {
      const value = now().props[field.dataset.easyWord];
      typed(field.dataset.easyWord, sameEverywhere(field.value) ? inNine(function () { return field.value.trim(); }) : typedWords(value, mainLanguage(), field.value, byItself(value)));
    });
    on('[data-easy-word]', 'focus', function (field) {
      field.dataset.been = 'yes';
      // the language that is typed is the one on the picture
      if (turnNow().indexOf(mainLanguage()) === -1) { previewLanguage = mainLanguage(); renderCanvas(); }
    });
    on('[data-easy-word]', 'change', function () { saveDraft(); });
    on('[data-live]', 'click', function (button) {
      const key = button.dataset.liveFor, field = $('[data-easy-word="' + key + '"]', box), value = now().props[key];
      const last = putLive(field, button.dataset.live);
      typed(key, sameEverywhere(field.value) ? inNine(function () { return field.value.trim(); })
        : last && byItself(value) ? inNine(function (code) { return value[code] + ' ' + button.dataset.live; }) : typedWords(value, mainLanguage(), field.value, byItself(value)));
    });
    on('[data-easy-ready]', 'click', function (button) {
      pickReady(function (map) { commitProp(module, button.dataset.easyReady, map); easyClose(); shown(); }, easyClose);
    });
    on('[data-easy-nine]', 'click', function (button) {
      const key = button.dataset.easyNine;
      languagesWindow(now().props[key], function (map) { commitProp(module, key, map); renderCanvas(); keepSoon(); }, function () { saveDraft(); renderEasyPanel(true); });
    });
    const colour = function (name, value) {
      if (name === 'background') { documentModel.canvas.background = value; delete documentModel.canvas.backgroundFrom; }
      else if (name.indexOf('paint-') === 0) asOneHead(function () { setPaint(name.slice(6), value); });
      else if (name.indexOf('row-') === 0) rowChoice(name.slice(4), value);
      else if (name.indexOf('many-') === 0) colourAll(name, value);
      else {
        if (name === 'behind') keepBehind(module, { colour: value.toLowerCase() }); else if (name === 'frame-line') keepFrame(module, { colour: value.toLowerCase() }); else commitProp(module, name, value);
        if (name === 'fill') commitChoice(module, 'fillFrom', 'none', 'none');
      }
    };
    on('[data-swatch]', 'click', function (button) { colour(button.dataset.swatch, button.dataset.colour); shown(); again('[data-swatch="' + button.dataset.swatch + '"][data-colour="' + button.dataset.colour + '"]'); });
    on('[data-any-colour]', 'input', function (input) { colour(input.dataset.anyColour, input.value); renderCanvas(); });
    on('[data-kit-colour]', 'click', function (button) { keepColour(button.dataset.kitColour, button.dataset.kept === 'true'); });
    on('[data-any-colour]', 'change', function (input) { colour(input.dataset.anyColour, input.value); shown(); });
    on('[data-choice]', 'click', function (button) {
      const name = button.dataset.choice, value = button.dataset.value;
      if (name.indexOf('row-') === 0) rowChoice(name.slice(4), name === 'row-weight' ? Number(value) : value);
      else if (name === 'direction' && ['flight-piece', 'city-photo', 'earth-map', 'sign'].indexOf(module.type) !== -1) commitChoice(module, 'direction', value, 'departures');
      else if (name === 'route') commitChoice(module, 'route', value, Schema.earthRoute(documentModel.family, {}, earthUnder(now())));
      else if (name === 'direction') setDirection(module, value);
      else if (name === 'view') commitChoice(module, 'view', value, 'rows');
      else if (name === 'oneBelt') commitChoice(module, 'oneBelt', value === 'one', false);
      else if (name === 'here') commitChoice(module, 'here', value === 'here', false);
      else if (name === 'sayHours') commitChoice(module, 'sayHours', value, hoursUsual());
      else if (name === 'shape') turnScreen(value);
      else if (name === 'later') commitChoice(module, 'later', value === 'later', false);
      else if (name === 'arrange') {
        const lost = arrangeScreen(value);
        if (lost) toast(lost === 1 ? 'One part found no room in this layout. Move it, or hide it.' : lost + ' parts found no room in this layout. Move them, or hide them.');
      }
      else if (name === 'corners') { if (value === 'square') documentModel.canvas.corners = 'square'; else delete documentModel.canvas.corners; }
      // My own starts from the colours on the screen now
      else if (name === 'paintWay') asOneHead(function () { if (value !== 'own') delete documentModel.canvas.paint; else if (!Schema.checkinLook(documentModel.canvas).paint) documentModel.canvas.paint = Render.checkinColours(documentModel, renderContext()); });
      else if (name === 'align') commitChoice(module, 'align', value, isArtPiece(module) ? 'center' : alignUsual(module));
      else if (name === 'stand') commitProp(module, 'stand', value);
      // v24334 - a sign: which one, its circle, and where the arrow points to
      else if (name === 'sign') { commitProp(module, 'shows', value); }
      else if (name === 'round') commitChoice(module, 'round', value, 'shine');
      else if (name === 'moves') commitChoice(module, 'moves', value, 'none');
      else if (name === 'points') commitChoice(module, 'points', value, 'n');
      else if (name === 'fillFrom') commitChoice(module, 'fillFrom', value, 'none');
      // v24322 - a colour or a picture of their own: the picture is picked first
      else if ((name === 'plate' || name === 'surface') && value === 'picture') { if (!(Schema.behindOf(module.type, now().props) || {}).picture) pictureBehind(module); return; }
      else if ((name === 'plate' || name === 'surface') && value === 'colour') { if (!(Schema.behindOf(module.type, now().props) || {}).colour) keepBehind(module, { colour: '#0b2545' }); }
      else if (name === 'frame-line') keepFrame(module, { line: Number(value) });
      else if (name === 'frame-round') { if (Schema.FRAME.rounded.indexOf(module.type) !== -1) { commitChoice(module, 'radius', Number(value), 0); if (now().props.foot) commitChoice(module, 'foot', false, false); } else keepFrame(module, { round: Number(value) }); }
      else if (name === 'thick') thicken(module, Number(value));
      else if (name === 'showAll') commitChoice(module, 'showAll', value === 'all', false);
      else if (name === 'together') commitChoice(module, 'together', Number(value), 1);
      else if (name === 'logoAs') commitChoice(module, 'logoAs', value, '');
      else if (name === 'back-focus') { if (value === 'c') delete documentModel.canvas.backgroundFocus; else documentModel.canvas.backgroundFocus = value; }
      else if (name === 'back-shade') { if (value === '0') delete documentModel.canvas.backgroundShade; else documentModel.canvas.backgroundShade = Number(value); }
      // (of a picture itself, and not of one behind a part)
      else if ((name === 'shade' || name === 'focus') && Schema.BEHIND.types.indexOf(module.type) === -1) commitChoice(module, name, name === 'shade' ? Number(value) : value, name === 'shade' ? 0 : 'c');
      else if (name === 'shade' || name === 'focus') {
        const its = Schema.behindOf(now().type, now().props);
        if (name === 'shade') its.shade = Number(value); else its.focus = value;
        keepBehind(module, Object.assign({ picture: its.picture, shade: its.shade }, its.focus === 'c' ? {} : { focus: its.focus }));
      }
      else if (name === 'plate') { commitChoice(module, 'plate', value, 'none'); commitChoice(module, 'surface', 'none', 'none'); keepBehind(module, null); }
      else if (name === 'weight') commitChoice(module, 'weight', Number(value), module.type === 'head-piece' && module.props.shows === 'time' ? 900 : 700);
      else if (name === 'clock-thick') commitChoice(module, 'thick', Number(value), isDateAlone(module) ? 400 : 800);
      else if (name === 'lineUp') commitChoice(module, 'lineUp', value, 'right');
      else if (name === 'halves') commitChoice(module, name, value, documentModel.family === 'checkin' ? 'fits' : 'turn');
      else if (name === 'both') { sayBoth(value === 'side'); return; }
      else if (name === 'tabSide') asOneHead(function () { commitChoice(module, name, value, 'right'); });
      else if (name === 'fit') commitChoice(module, 'fit', value, 'contain');
      else if (name === 'surface') { commitChoice(module, 'surface', value, 'none'); if (Schema.BEHIND.types.indexOf(module.type) !== -1) keepBehind(module, null); }
      else if (name === 'entrance' || name === 'entranceMs') {
        if (name === 'entrance') commitChoice(module, 'entrance', value, 'none'); else commitChoice(module, 'entranceMs', Number(value), 800);
        delete partsOn[module.id];   // it comes on again, to be seen
      } else {
        const sizes = isLogoPiece(module) || isGatePiece(module) ? null : wordSizes(module), at = now().layout, fills = value === 'box';
        // (a card keeps its place, and the size it would have without it)
        if (module.type === 'flight-piece') commitChoice(module, 'fitBox', fills, false);
        else if (module.type === 'text' || module.type === 'clock') commitChoice(module, 'fitFull', fills, false);
        if (sizes && !fills) commitProp(module, 'size', sizes[value]);
        if (fills) { shown(); again('[data-choice="size"][data-value="box"]'); return; }
        if (module.type === 'sign') commitLayout(module, clampLayout(signBox(value, at), moduleKeepsSafe(module)));
        else if (module.type === 'logo' || module.type === 'city-photo' || module.type === 'earth-map') {
          // (all of the screen: to its very edge, and behind the rest)
          const whole = value === 'whole', keeps = !whole && moduleKeepsSafe(module);
          commitLayout(module, clampLayout(module.type === 'logo' ? logoBox(shapeOfBox(at), value, at) : photoBox(value, at), keeps));
          if (whole) {
            module.props.keepSafe = false; putInOrder(module, false);
            // (the Earth over a photo that is all over the screen, or it was never seen)
            if (module.type === 'earth-map') putInOrder(documentModel.modules.filter(Render.isWholePhoto), false);
          }
        } else if (isDateAlone(module)) {
          // (one line, round the same middle; as wide as it was)
          const high = Math.max(4, sizes[value] * documentModel.canvas.width / documentModel.canvas.height * 1.5);
          commitLayout(module, clampLayout({ x: at.x, y: at.y + (at.h - high) / 2, w: at.w, h: high }, moduleKeepsSafe(module)));
        } else
        commitLayout(module, clampLayout(module.type === 'flight-piece' ? pieceBox(now().props.shows, value, now().layout) : sizedLayout(module.type, now().layout, value, documentModel.canvas.width / documentModel.canvas.height), moduleKeepsSafe(module)));
      }
      shown(); again('[data-choice="' + name + '"][data-value="' + value + '"]');
    });
    on('[data-onoff]', 'click', function (button) {
      const name = button.dataset.onoff, turned = button.getAttribute('aria-checked') !== 'true';
      if (name.indexOf('row-') === 0) rowChoice(name.slice(4), turned);
      else if (name === 'headBar') { commitChoice(module, 'showDate', turned, true); commitChoice(module, 'showCounters', turned, true); }
      else if (name === 'showDate' || name === 'showClock' || name === 'showCounters' || name === 'showTitle') commitChoice(module, name, turned, true);
      else if (['stepOnline', 'stepBags', 'stepSecurity'].indexOf(name) !== -1) commitChoice(module, name, turned, true);
      else if (name === 'showLabel') commitChoice(module, 'showLabel', turned, Render.pieceLabelled({ shows: module.props.shows }));
      else if (name.indexOf('col-') === 0) setColumn(module, name.slice(4), turned);
      // (of a box it can only be put back: it stays written down)
      else if (name === 'lean' && module.type === 'box') commitProp(module, name, turned);
      else if (name === 'clock24' || name === 'big' || name === 'white' || name === 'spread' || name === 'fitFull' || name === 'lean') commitChoice(module, name, turned, false);
      else if (name === 'airy') commitChoice(module, name, turned ? 0.12 : 0, 0);
      else if (name === 'uppercase') commitChoice(module, name, turned, inCapitalsAlways(module));
      else if (name === 'logoAs') commitChoice(module, name, turned ? 'name' : 'sign', 'sign');
      else if (name === 'instead') commitChoice(module, 'instead', turned, false);
      else if (name === 'airline-background') { if (turned) documentModel.canvas.backgroundFrom = Schema.AIRLINE_COLOUR; else delete documentModel.canvas.backgroundFrom; }
      else if (name === 'ink-fill') commitChoice(module, 'fillFrom', turned ? Schema.INK_COLOUR : 'none', 'none');
      else if (name === 'lit') commitProp(module, 'lit', turned || (overrideTargetScene() ? false : null));
      else if (name === 'two-colours') commitProp(module, 'fill2', turned ? '#0b2545' : overrideTargetScene() && module.props.fill2 ? now().props.fill || '#f9c20b' : null);
      else if (name === 'card-fill') commitChoice(module, 'fillFrom', turned ? Schema.CARD_COLOUR : 'none', 'none');
      else if (name === 'airport-fill') commitChoice(module, 'fillFrom', turned ? Schema.AIRPORT_COLOURS : 'none', 'none');
      else if (name === 'airline-fill') commitChoice(module, 'fillFrom', turned ? Schema.AIRLINE_COLOUR : 'none', 'none');
      else {
        // of the part itself, in every look
        if (turned === (moduleDefinition(module).keepSafe === false)) delete module.props.keepSafe; else module.props.keepSafe = !turned;
        commitLayout(module, clampLayout(now().layout, !turned, module));
      }
      shown(); again('[data-onoff="' + name + '"]');
    });
    on('[data-place]', 'change', function (input) {
      const layout = Object.assign({}, now().layout), key = input.dataset.place;
      if (input.value.trim() !== '') layout[key] = percentFromPx(input.value, key === 'x' || key === 'w' ? 'x' : 'y');
      commitLayout(module, clampLayout(layout, moduleKeepsSafe(module), module));
      showPlace(now().layout); renderCanvas(); saveDraft();
    });
    const slid = function (input) {
      const value = Number(input.value);
      if (input.dataset.slide === 'opacity') commitChoice(module, 'opacity', 100 - value, 100); else commitChoice(module, input.dataset.slide, value, 0);
      renderCanvas();
    };
    on('[data-slide]', 'input', slid);
    on('[data-slide]', 'change', function (input) { slid(input); saveDraft(); });
    on('[data-ck-font]', 'click', function (button) {
      const font = button.dataset.ckFont;
      // (wider letters make a wider tab: what stands beside it makes room)
      const of = documentModel.id, take = function () {
        if (documentModel.id !== of) return;
        asOneHead(function () { if (font) documentModel.canvas.font = font; else delete documentModel.canvas.font; });
        shown(); again('[data-ck-font="' + font + '"]');
      };
      if (documentModel.modules.some(isBareHeader)) withLetters(font, take); else take();
    });
    on('[data-font]', 'click', function (button) {
      commitChoice(module, 'font', button.dataset.font || 'airport', 'airport');
      shown(); again('[data-font="' + button.dataset.font + '"]');
    });
    // (where its box is full they are smaller than asked for: one less is less
    // than what is seen, and one more needs a larger box first)
    on('[data-many-font]', 'click', function (button) { letterAll(button.dataset.manyFont); shown(); again('[data-many-font="' + button.dataset.manyFont + '"]'); });
    on('[data-letters]', 'click', function (button) {
      const more = Number(button.dataset.letters), full = lettersCut(module.id), high = letterPixels(now());
      if (full && more > 0) { toast('Its box is full. Make the box larger first.'); return; }
      const seen = full ? Math.round(lettersSeen(module.id) / $('#studioCanvas').clientWidth * documentModel.canvas.width) : high;
      if (!keepLetters(module, seen + more * 2)) { toast(more > 0 ? 'It is as big as it can be.' : 'It is as small as it can be.'); return; }
      shown(); again('[data-letters="' + button.dataset.letters + '"]');
    });
    // (the field stays as it is, with the cursor in it)
    on('[data-letters-size]', 'change', function (input) {
      const kept = input.value.trim() !== '' && keepLetters(module, Number(input.value));
      input.value = letterPixels(now());
      if (!kept) return;
      showPlace(now().layout); renderCanvas();
      saveDraft(lettersCut(module.id) ? 'Its box is too small for letters this high. Make the box larger.' : '');
    });
    on('[data-seconds]', 'change', function (input) {
      documentModel.languages.rotationSeconds = Math.min(60, Math.max(4, Math.round(Number(input.value)) || 12));
      input.value = documentModel.languages.rotationSeconds;
      saveDraft();
    });
    on('[data-look-do]', 'click', function (button) {
      const look = documentModel.scenes.find(function (item) { return item.id === button.dataset.look; });
      if (button.dataset.lookDo === 'add') lookWindow(null);
      else if (button.dataset.lookDo === 'change') lookWindow(look);
      else if (button.dataset.lookDo === 'delete') deleteLook(look);
      else { lowerLook(look.id); shown(); }
    });
    on('[data-row-do]', 'click', function (button) { rowDo(button.dataset.rowDo, button.dataset.rowOf); });
    on('[data-row-place]', 'change', function (input) { rowTyped(input.dataset.rowPlace, input.value, input.dataset.rowOf); });
    on('[data-rows]', 'click', function (button) {
      commitProp(module, 'maxRows', Math.min(12, Math.max(3, (Number(now().props.maxRows) || 5) + Number(button.dataset.rows))));
      shown(); again('[data-rows="' + button.dataset.rows + '"]');
    });
    on('[data-airline]', 'change', function (select) {
      asOneHead(function () { setAirline(select.value); });
      $('[data-no-flights]', box).textContent = noFlightsLine(select.value);
      // (with every airline a header has no logo of one: that piece of it is gone)
      if (module && selectedModuleId !== module.id) shown(); else renderCanvas();
      saveDraft();
    });
    if (module) bindCounters(box, module, shown);
    on('[data-ad-out]', 'click', function (button) {
      const pictures = Render.adPictures(now().props), gone = pictures.splice(Number(button.dataset.adOut), 1)[0];
      if (pictures.indexOf(gone) === -1 && adPicked && adPicked.src === gone) adPicked = null;
      commitProp(module, 'images', pictures.length || overrideTargetScene() && Render.adPictures(module.props).length ? pictures : null);
      // (its times go with it, once no look has it: put in again, it always shows)
      if (adPlaces(module).indexOf(gone) === -1) keepAdTime(module, { src: gone });
      shown();
    });
    if (module && module.type === 'advertisement') bindAdverts(module, now, on, shown, again);
    on('[data-easy-add]', 'click', function (button) { easyAdd(button.dataset.easyAdd, button.dataset.shows); });
    on('[data-show-part]', 'click', function (button) { if (showAgain(hidden[Number(button.dataset.showPart)])) shown(); });
    on('[data-part]', 'click', function (button) { selectModule(button.dataset.part); });
    on('[data-pair]', 'change', function (select) { asOneHead(function () { pickPair(Number(select.dataset.pair), select.value); }); shown(); again('[data-pair="' + select.dataset.pair + '"]'); });
    on('[data-easy]', 'click', function (button) {
      const what = button.dataset.easy;
      if (what === 'up') { selectedModuleId = null; renderCanvas(); renderEasyPanel(); return; }
      if (what === 'gate-start') { startGate(); shown('There they are. Click one to change it.'); return; }
      if (what === 'usual-pair') { asOneHead(function () { setCheckinPair('', ''); }); shown(); return; }
      if (what === 'as-usual') { const own = ((moduleOverride(module.id) || {}).props || {}).row; clearOverride(module.id); if (own && own.heads !== 'apart') titlesBack(module.id); shown('As in the usual look again.'); return; }
      if (what === 'pieces') { intoPieces(module); return; }
      if (what === 'split') { splitCounters(module); return; }
      if (what === 'usual-colour') { commitProp(module, 'color', null); shown(); return; }
      if (what === 'copy') { duplicateModule(module); return; }
      if (what === 'delete') { removeModule(module); return; }
      if (what === 'smaller' || what === 'bigger') { growPart(now(), what === 'bigger'); again('[data-easy="' + what + '"]'); return; }
      if (isOrder(what)) { putOver([module], what); again('[data-easy="' + what + '"]'); return; }
      if (what === 'hide') { hideModule(module); return; }
      if (what === 'take') { takeAlong([now()]); return; }
      if (what === 'paste') { pasteHere(null); return; }
      if (what === 'picture') { openAssetPicker(function (path) { commitProp(module, 'src', path); shown(); }); return; }
      if (what === 'ad-picture') { openAssetPicker(function (path) { if (adPlaces(module).indexOf(path) === -1) keepAdTime(module, { src: path }); commitProp(module, 'images', Render.adPictures(now().props).concat([path]).slice(0, 8)); shown(); }); return; }
      if (what === 'own-logo') { chooseOwnLogo(); return; }
      if (what === 'logo-everywhere') { logoEverywhere(now()); return; }
      if (what === 'logo-nowhere' || what === 'own-nowhere') { logoNowhere(what === 'own-nowhere'); return; }
      if (what === 'white-logo') { chooseWhite(now()); return; }
      if (what === 'no-white') { keepLogos({ white: { src: colourLogo(now()), white: '' } }, 'Its white version is out.'); return; }
      if (what === 'airline-logos') { airlineLogos(); return; }
      if (what === 'other-logo') { chooseLogoHere(module); return; }
      if (what === 'usual-logo') { wearLogo(module, null); return; }
      if (what === 'first-logo') { wearLogo(module, 'none'); return; }
      if (what === 'behind-picture') { pictureBehind(module); return; }
      if (what === 'no-behind') { keepBehind(module, null); shown(); return; }
      if (what === 'logo') { openAssetPicker(function (path) { documentModel.brand.logo = path; shown(); }); return; }
      if (what === 'no-logo') { documentModel.brand.logo = ''; shown(); return; }
      if (what === 'back-picture') { openAssetPicker(function (path) { documentModel.canvas.backgroundImage = path; documentModel.canvas.backgroundFit = documentModel.canvas.backgroundFit || 'cover'; shown(); }); return; }
      if (what === 'no-back') { delete documentModel.canvas.background; delete documentModel.canvas.backgroundFrom; ['backgroundImage', 'backgroundFit', 'backgroundFocus', 'backgroundShade'].forEach(function (key) { delete documentModel.canvas[key]; }); shown(); }
    });
  }

  // "Not on the picture" > Show: a part hidden, or deleted (made anew where
  // the layout of the screen puts it, v24287). Where its place was given away
  // since, it gets a new one, not a place over another part; false, and said,
  // when there is none.
  function showAgain(part) {
    if (part.ids) return showSectionAgain(part.ids);
    const back = part.id ? moduleById(part.id) : Schema.normalizeModule({ type: part.type, order: topOrder(), layout: Schema.checkinSpot(arrangeNow(), part.type) || Schema.moduleLayoutDefaults(documentModel.family, part.type) }, documentModel.family, documentModel.modules.length);
    const at = (placed().find(function (module) { return module.id === back.id; }) || back).layout;
    const taken = makesRoom() && onPicture(placed()).some(function (module) { return module.id !== back.id && boxesMeet(module.layout, at); });
    const room = taken ? checkinRoom(placed(), back.type) : null;
    if (taken && !room && roomGivers(placed()).length) { toast(NO_ROOM); return false; }
    if (!part.id) { back.enabled = !overrideTargetScene(); documentModel.modules.push(back); }
    if (room) { moveAll(room.moves); commitLayout(back, room.layout); }
    commitEnabled(back, true);
    selectedModuleId = back.id;
    return true;
  }

  // in front of, or behind, everything else on the picture (one part, or those
  // of a section, which stay in their own order)
  // v24323 - BEHIND: first behind what it is kept together with, and from there
  // behind everything. The ground of a card goes back under its own number, and
  // not under the photo of the screen.
  // (what is hidden counts for nothing: one that is left alone of its section is
  // a part as any other, as in the list. In another look they can stand elsewhere)
  function shownNow() {
    const seen = {};
    onPicture(placed()).forEach(function (part) { seen[part.id] = part; });
    return seen;
  }
  function putBehind(module) {
    const all = inOrder(documentModel.modules), seen = shownNow(), low = all.find(function (other) { return other !== module && !!module.section && other.section === module.section && !!seen[other.id]; });
    if (!low || all.indexOf(low) > all.indexOf(module)) { putInOrder(module, false); return; }
    all.splice(all.indexOf(module), 1); all.splice(all.indexOf(low), 0, module);
    all.forEach(function (other, index) { other.order = index; });
  }
  const ORDERS = [['front', 'To the front'], ['forward', 'One forward'], ['back', 'One back'], ['behind', 'To the back']];
  function isOrder(what) { return ORDERS.some(function (item) { return item[0] === what; }); }
  // one part, or those of a section
  function putOver(parts, what) {
    const moved = parts.map(function (part) { return moduleById(part.id); }), ahead = what === 'forward';
    let said = '';
    if (what === 'front') putInOrder(moved, true);
    else if (what === 'behind') { if (moved.length === 1) putBehind(moved[0]); else putInOrder(moved, false); }
    else {
      const passed = oneStep(moved, ahead);
      if (!passed) { toast(ahead ? 'Nothing lies over it.' : 'Nothing lies under it.'); return; }
      said = (ahead ? 'Now in front of “' : 'Now behind “') + passed + '”.';
    }
    renderCanvas(); renderEasyPanel(true); saveDraft(said);
  }
  // v24324 - ONE STEP: past the next thing that it touches, so that every press
  // is seen. Of a section only those go that are not past it yet: they can have
  // other parts between them. What is kept together is passed as one, unless it
  // is one of them, or something else that they touch lies in between.
  // The name of what was passed, or ''.
  function oneStep(moved, ahead) {
    const all = inOrder(documentModel.modules), seen = shownNow(), line = ahead ? all : all.slice().reverse(), at = function (part) { return line.indexOf(part); };
    const touches = function (other, before) { return !!seen[other.id] && moved.indexOf(other) === -1 && moved.some(function (part) { return !!seen[part.id] && at(part) < at(before) && boxesMeet(seen[part.id].layout, seen[other.id].layout); }); };
    const next = line.find(function (other) { return touches(other, other); });
    if (!next) return '';
    const own = !next.section || moved.some(function (part) { return part.section === next.section; });
    const mates = own ? [next] : line.filter(function (other) { return other.section === next.section; }), last = mates[mates.length - 1];
    const whole = mates.filter(function (other) { return !!seen[other.id]; }).length > 1 && !line.slice(at(next), at(last)).some(function (other) { return mates.indexOf(other) === -1 && touches(other, other); }), to = whole ? last : next;
    const going = line.filter(function (part) { return moved.indexOf(part) !== -1 && at(part) < at(to); }), rest = line.filter(function (part) { return going.indexOf(part) === -1; });
    rest.splice.apply(rest, [rest.indexOf(to) + 1, 0].concat(going));
    (ahead ? rest : rest.reverse()).forEach(function (other, index) { other.order = index; });
    return whole ? sectionById(next.section).name : partName(next);
  }
  function putInOrder(which, front) {
    const moved = [].concat(which), rest = inOrder(documentModel.modules.filter(function (other) { return moved.indexOf(other) === -1; }));
    (front ? rest.concat(inOrder(moved)) : inOrder(moved).concat(rest)).forEach(function (other, index) { other.order = index; });
  }

  // Where something new covers the least, and above all not the middle of a
  // part, where its words are. (edge: how far from the edge it is kept, so
  // that nothing moves it afterwards, onto the one beside it)
  function freePlace(modules, w, h, edge) {
    const inset = edge || 2;
    const over = function (x, y, box) {
      return Math.max(0, Math.min(x + w, box.x + box.w) - Math.max(x, box.x)) * Math.max(0, Math.min(y + h, box.y + box.h) - Math.max(y, box.y));
    };
    const there = modules.filter(function (module) { return module.enabled !== false; }).map(function (module) { return module.layout; });
    let best = null;
    for (let y = inset; y <= 100 - inset - h + 0.01; y += 2) {
      for (let x = inset; x <= 100 - inset - w + 0.01; x += 4) {
        const cost = there.reduce(function (sum, box) {
          return sum + over(x, y, box) + 4 * over(x, y, { x: box.x, y: box.y + box.h / 4, w: box.w, h: box.h / 2 });
        }, 0);
        if (!best || cost < best.cost - 0.01) best = { x: x, y: y, cost: cost };
      }
    }
    return best ? { x: best.x, y: best.y } : { x: Math.max(0, (100 - w) / 2), y: Math.max(0, (100 - h) / 2) };
  }

  // On a screen built from empty, what is added stands in line with what is
  // there, one gap apart, in the order it is read, never on another part.
  // inRows: at the end of a row, or at the left under them; without it, beside
  // or under any part. Null when no such place is left.
  function tidyPlace(modules, w, h, inRows) {
    const left = 4, top = 5, gapX = 2, gapY = 3.5, near = 0.01;
    const there = onPicture(modules).map(function (module) { return module.layout; });
    const across = [left], down = [top];
    there.forEach(function (box) { across.push(box.x, box.x + box.w + gapX); down.push(box.y, box.y + box.h + gapY); });
    let best = null;
    down.forEach(function (y) {
      across.forEach(function (x) {
        if (x < SAFE_INSET || y < SAFE_INSET || x + w > 100 - SAFE_INSET + near || y + h > 100 - SAFE_INSET + near) return;
        if (inRows && Math.abs(x - left) > near && !there.some(function (box) { return Math.abs(box.y - y) <= near; })) return;
        if (best && (y > best.y + near || Math.abs(y - best.y) <= near && x >= best.x)) return;
        if (there.some(function (box) { return x < box.x + box.w + gapX - near && box.x < x + w + gapX - near && y < box.y + box.h + gapY - near && box.y < y + h + gapY - near; })) return;
        best = { x: x, y: y };
      });
    });
    return best;
  }

  // THE USUAL THINGS OF A GATE, each in its place, for a gate screen with
  // nothing on it yet: a start to change, piece by piece, like any other.
  const GATE_START = [['logo', 4, 6, 12, 21.4], ['flight', 18.5, 6, 45, 10.5, { size: 4.8 }], ['status', 18.5, 16.8, 45, 10.6, { size: 4.8 }], ['gate', 66, 6, 30, 21.4, { size: 8, weight: 900, align: 'right' }],
    ['city', 4, 31, 92, 26, { size: 10.5, weight: 900 }], ['boarding', 4, 60, 30, 20, { size: 6.4 }], ['time', 36, 60, 30, 20, { size: 6.4 }], ['countdown', 68, 60, 28, 20, { size: 6.4, color: '#f9c20b' }], ['weather', 4, 83, 48, 13, { size: 3.4 }], ['clock', 54, 83, 42, 13, { size: 3.4 }]];
  function startGate() {
    GATE_START.forEach(function (item) {
      const order = topOrder(), clock = item[0] === 'clock';
      documentModel.modules.push(Schema.normalizeModule({ type: clock ? 'clock' : 'flight-piece', order: order, props: Object.assign(clock ? {} : { shows: item[0] }, item[5]), layout: { x: item[1], y: item[2], w: item[3], h: item[4] } }, documentModel.family, order));
    });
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
  const ROOM = { image: [12, 18], logo: [12, 18], 'head-piece': [8, 10], 'checkin-steps': [20, 34], 'flight-assignment': [24, 38], 'counter-status': [18, 28], 'queue-guidance': [8, 8] };
  const GIVES = { 'flight-assignment': 24, 'counter-status': 18, 'checkin-steps': 22 };
  const WAS = { 'flight-assignment': 38, 'counter-status': 28, 'checkin-steps': 37 };
  function tidyBox(box) {
    const round = function (value) { return Math.round(value * 100) / 100; };
    return { x: round(box.x), y: round(box.y), w: round(box.w), h: round(box.h) };
  }
  function boxesMeet(a, b) { return a.x < b.x + b.w - 0.3 && b.x < a.x + a.w - 0.3 && a.y < b.y + b.h - 0.3 && b.y < a.y + a.h - 0.3; }
  function onPicture(modules) { return modules.filter(function (module) { return module.enabled !== false; }); }
  // the flights and the counters, the upper one first, when they stand across the screen
  // (v24287: in the layout "Side by side", the two beside each other, as one row)
  function roomGivers(modules) { return giverRows(modules).reduce(function (all, row) { return all.concat(row.parts); }, []); }
  // v24330 - the signs of the counters where one was split: together they fill
  // one place, and give and take room as the one they were
  function fillOne(parts) {
    const all = rowOf(parts), full = parts.reduce(function (sum, part) { return sum + part.layout.w * part.layout.h; }, 0);
    return full / (all.w * all.h) > 0.85 && !parts.some(function (part, index) { return parts.slice(index + 1).some(function (other) { return boxesMeet(part.layout, other.layout); }); });
  }
  // the layout of a check-in screen (studio-schema.js CHECKIN_ARRANGE)
  function arrangeNow() { return Schema.checkinLook(documentModel.canvas).arrange; }
  // The rows of the givers, the upper one first: one each, or side by side the
  // flights and the counters that stand in one row across the screen.
  function giverRows(modules) {
    const all = onPicture(modules).filter(function (module) { return GIVES[module.type]; }), signs = all.filter(function (module) { return module.type === 'counter-status'; }), one = signs.length > 1 && fillOne(signs);
    const things = all.filter(function (module) { return !one || signs.indexOf(module) === -1; }).map(function (module) { return rowOf([module]); }).concat(one ? [rowOf(signs)] : []).sort(function (a, b) { return a.y - b.y; });
    if (arrangeNow() !== 'side') return things.filter(function (thing) { return thing.w >= 85; });
    const rows = [];
    things.forEach(function (thing) {
      const last = rows[rows.length - 1];
      if (last && thing.y < last.y + last.h - 0.3) last.things.push(thing); else rows.push({ y: thing.y, h: thing.h, things: [thing] });
    });
    return rows.map(function (row) { return Object.assign(rowOf(row.things.reduce(function (parts, thing) { return parts.concat(thing.parts); }, [])), { things: row.things }); }).filter(function (row) {
      const even = row.things.every(function (thing) { return Math.abs(thing.y - row.y) < 0.3 && Math.abs(thing.h - row.h) < 0.3; });
      return row.w >= 85 && (row.things.length === 1 || row.things.length === 2 && even);
    });
  }
  // the parts of a row that gets another height or goes up or down
  function rowTo(row, y, h) { return row.parts.map(function (module) { return [module, onto(module.layout, row, { x: row.x, y: y, w: row.w, h: h })]; }); }
  function rowOf(parts) {
    const x = Math.min.apply(null, parts.map(function (module) { return module.layout.x; })), y = Math.min.apply(null, parts.map(function (module) { return module.layout.y; }));
    const r = Math.max.apply(null, parts.map(function (module) { return module.layout.x + module.layout.w; })), b = Math.max.apply(null, parts.map(function (module) { return module.layout.y + module.layout.h; }));
    return { parts: parts, x: x, y: y, w: r - x, h: b - y };
  }
  // how tall the flights or the counters were made in this layout
  function wasOf(type) { const spot = Schema.checkinSpot(arrangeNow(), type); return spot ? spot.h : WAS[type]; }
  // Where it goes, and what moves for it: { layout, moves: [[module, layout]] }, or null.
  function checkinRoom(modules, type) {
    const least = (ROOM[type] || [8, 12])[0], most = (ROOM[type] || [8, 12])[1], gap = 2;
    const there = onPicture(modules), givers = roomGivers(modules);
    // the right half of a row that one part has to itself (one of a section
    // keeps its shape: v24308)
    const alone = there.find(function (module) {
      const at = module.layout;
      return !GIVES[module.type] && !module.section && module.type !== 'airline-brand' && at.w >= 85 && at.h >= least && at.h <= 30 && !there.some(function (other) { return other !== module && boxesMeet(other.layout, at); });
    });
    if (alone && !GIVES[type]) {
      const at = alone.layout, half = (at.w - 1) / 2;
      return { layout: tidyBox({ x: at.x + half + 1, y: at.y, w: half, h: at.h }), moves: [[alone, tidyBox({ x: at.x, y: at.y, w: half, h: at.h })]] };
    }
    if (!givers.length) return null;
    // a row of two side by side gives as one: as much as the one with least to give
    const rows = giverRows(modules);
    const first = rows[0], last = rows[rows.length - 1], end = last.y + last.h;
    // something of their own stands between them: the column is not ours to move
    const column = { x: last.x, y: first.y, w: last.w, h: end - first.y };
    if (there.some(function (module) { return givers.indexOf(module) === -1 && boxesMeet(module.layout, column); })) return null;
    const spareOf = function (row) { return Math.min.apply(null, row.parts.map(function (module) { const its = module.layout.h, spare = Math.max(0, its - GIVES[module.type]); return row.h - its < 0.5 ? spare : spare * row.h / its; })); };
    const spare = rows.reduce(function (sum, row) { return sum + spareOf(row); }, 0);
    const high = Math.min(most, spare - gap);
    if (high < least) return null;
    let need = high + gap;
    const taken = new Map();
    Object.keys(GIVES).forEach(function (name) {
      rows.filter(function (row) { return row.parts[0].type === name; }).forEach(function (row) {
        const some = Math.min(need, spareOf(row));
        taken.set(row, some); need -= some;
      });
    });
    let up = 0;
    const moves = [];
    rows.forEach(function (row) {
      const some = taken.get(row) || 0;
      moves.push.apply(moves, rowTo(row, row.y - up, row.h - some));
      up += some;
    });
    return { layout: tidyBox({ x: last.x, y: end - high, w: last.w, h: high }), moves: moves };
  }
  // Things of one row or one column, one after the other over all of a place, each
  // with as much more as it had of it; any other way round, as the place they fill.
  function shareOut(parts, all) {
    const gap = 2, way = [['x', 'w', 'y', 'h'], ['y', 'h', 'x', 'w']].find(function (way) { return parts.every(function (part) { return Math.abs(part.layout[way[2]] - all[way[2]]) < 0.3 && Math.abs(part.layout[way[3]] - all[way[3]]) < 0.3; }); });
    if (!way) { const left = rowOf(parts); return parts.map(function (module) { return [module, onto(module.layout, left, all)]; }); }
    const order = parts.slice().sort(function (a, b) { return a.layout[way[0]] - b.layout[way[0]]; }), sum = order.reduce(function (sum, part) { return sum + part.layout[way[1]]; }, 0), by = (all[way[1]] - gap * (order.length - 1)) / sum;
    let from = all[way[0]];
    return order.map(function (module) { const to = Object.assign({}, module.layout); to[way[0]] = from; to[way[1]] = module.layout[way[1]] * by; from += to[way[1]] + gap; return [module, tidyBox(to)]; });
  }
  // The other way round, for a part that was deleted or hidden: the one beside
  // it takes its half, or its row goes back to the flights and the counters.
  function checkinClose(modules, gone) {
    const at = gone.layout, there = onPicture(modules).filter(function (module) { return module !== gone; });
    // (in the place its layout made it in: v24287)
    const made = Schema.checkinSpot(arrangeNow(), gone.type) || (Schema.MODULE_REGISTRY.checkin.find(function (part) { return part.type === gone.type; }) || {}).layout;
    // a part in the place it was made in: the TV gives that away by itself,
    // and it comes back there with "Show"
    if (made && ['x', 'y', 'w', 'h'].every(function (key) { return Math.abs(made[key] - at[key]) < 0.5; })) return [];
    // (one of the signs of the counters: the others take its part of their place)
    const signs = gone.type === 'counter-status' ? there.filter(function (module) { return module.type === 'counter-status'; }) : [];
    if (signs.length && fillOne(signs.concat([gone]))) return shareOut(signs, rowOf(signs.concat([gone])));
    const beside = there.filter(function (module) { return module.layout.y < at.y + at.h - 0.3 && at.y < module.layout.y + module.layout.h - 0.3; });
    if (beside.length === 1) {
      const other = beside[0].layout;
      // side by side, the flights or the counters take the whole row of the other
      const pair = arrangeNow() === 'side' && GIVES[gone.type] && GIVES[beside[0].type];
      return Math.abs(other.y - at.y) < 0.3 && Math.abs(other.h - at.h) < 0.3 && (at.w < 50 && other.w < 50 || pair) && !boxesMeet(other, at)
        ? [[beside[0], tidyBox({ x: Math.min(other.x, at.x), y: other.y, w: Math.max(other.x + other.w, at.x + at.w) - Math.min(other.x, at.x), h: other.h })]] : [];
    }
    const givers = roomGivers(there);
    if (beside.length || !givers.length || at.w < 85) return [];
    // the flights or the counters themselves, after something was added: the
    // other one takes their height (the TV knows only the place they were made in)
    const rows = giverRows(there);
    if (GIVES[gone.type] && rows.length === 1 && (rows[0].things || [1]).length === 1) {
      const box = rows[0], from = Math.min(box.y, at.y), to = Math.max(box.y + box.h, at.y + at.h);
      const all = tidyBox({ x: box.x, y: from, w: box.w, h: to - from });
      return there.some(function (module) { return box.parts.indexOf(module) === -1 && boxesMeet(module.layout, all); }) ? [] : rowTo(box, all.y, all.h);
    }
    // a row of two side by side takes it back as one
    const last = rows[rows.length - 1], end = last.y + last.h;
    if (at.y < end - 0.3) return [];
    const between = there.filter(function (module) { return givers.indexOf(module) === -1 && module.layout.y >= end - 0.3 && module.layout.y < at.y; });
    const back = at.h + 2, given = new Map();
    let left = back;
    Object.keys(WAS).forEach(function (name) {
      const row = rows.find(function (item) { return item.parts.some(function (module) { return module.type === name; }); });
      if (row && given.has(row)) return;
      const some = row ? Math.min(left, Math.max(0, Math.min.apply(null, row.parts.map(function (module) { return wasOf(module.type) - row.h; })))) : 0;
      if (row) given.set(row, some);
      left -= some;
    });
    given.set(rows[0], (given.get(rows[0]) || 0) + left);
    let down = 0;
    const moves = [];
    rows.forEach(function (row) {
      const some = given.get(row) || 0;
      moves.push.apply(moves, rowTo(row, row.y + down, row.h + some));
      down += some;
    });
    return moves.concat(between.map(function (module) { const box = module.layout; return [module, tidyBox({ x: box.x, y: box.y + back, w: box.w, h: box.h })]; }));
  }
  // the parts where they stand in the look that is on the picture
  function placed() { return overrideTargetScene() ? Render.effectiveModules(documentModel, selectedScene) : documentModel.modules; }
  // in another look they move in that look only, and what comes back to its
  // usual place is no change any more
  function moveAll(moves) {
    moves.forEach(function (move) {
      if (!overrideTargetScene()) { move[0].layout = move[1]; return; }
      const usual = moduleById(move[0].id).layout, entry = overrideEntry(move[0].id);
      if (['x', 'y', 'w', 'h'].every(function (key) { return Math.abs(usual[key] - move[1][key]) < 0.05; })) delete entry.layout; else entry.layout = move[1];
      if (!Object.keys(entry).length) clearOverride(move[0].id);
    });
  }
  // the others take the place of a part that goes
  function closeUp(module) {
    if (!makesRoom()) return;
    const parts = placed(), gone = parts.find(function (other) { return other.id === module.id; });
    if (gone && gone.enabled !== false) moveAll(checkinClose(parts, gone));
  }
  function makesRoom() { return view === 'simple' && documentModel.family === 'checkin'; }
  const NO_ROOM = 'There is no room left on this screen. Delete or hide a part first.';

  // how big a list and an advert are made: room for five flights, a third of the screen
  function laterBox() { return documentModel.canvas.width < documentModel.canvas.height ? { w: 92, h: 12 } : { w: 50, h: 18 }; }
  const LIST_BOX = { 'flight-table': { w: 62, h: 60 }, 'claim-table': { w: 62, h: 60 }, advertisement: { w: 30, h: 50 }, 'checkin-steps': { w: 92, h: 44 }, 'head-piece': { w: 40, h: 10 } };
  // (a check-in screen has its rows: they are full)
  function noRoomFor(kind) { return makesRoom() && roomGivers(placed()).length > 0 && !checkinRoom(placed(), kind); }
  // (given: { path, at, shape, quiet }, a picture that was dropped on the screen,
  // where, and quiet when somebody is busy with something else. Then: is it on?)
  function easyAdd(type, shows, given) {
    if (!roomFor(1)) return;
    const look = overrideTargetScene(), local = shows === 'here';
    if (local) shows = 'weather';
    // on a check-in screen words are one more message, in the look of the one at its foot
    const kind = type === 'text' && makesRoom() ? 'passenger-message' : type;
    // (v24330: a thing of a header in pieces costs the flights no room)
    const spot = type === 'head-piece' ? headSpot(shows) : type === 'logo' && shows === 'airport' && !onPicture(placed()).some(function (part) { return headRole(part) === 'airport'; }) ? headSpot('airport') : null;
    const full = function () { return !spot && noRoomFor(kind); };
    if (full()) { toast(NO_ROOM); return; }
    const put = function (module) {
      // made in another look, it stands in that look only
      if (look) { module.enabled = false; (look.overrides = look.overrides || {})[module.id] = { enabled: true }; }
      documentModel.modules.push(module);
      if (given && given.quiet) { renderCanvas(); panelAgain(); saveDraft(); return; }
      selectedModuleId = module.id;
      renderCanvas(); renderEasyPanel(true); saveDraft();
    };
    if (spot) {
      const own = type === 'head-piece' ? Object.assign({}, spot.props, { shows: shows }, shows === 'airline' && airlineNow() ? { airline: airlineNow() } : {}) : {}, order = topOrder();
      put(Schema.normalizeModule(Object.assign({ type: type, order: order, props: own, layout: spot.layout }, spot.section ? { section: spot.section } : {}), documentModel.family, order));
      return;
    }
    const place = function (props, box) {
      const room = makesRoom() ? checkinRoom(placed(), kind) : null, order = topOrder();
      if (room) {
        const added = Schema.normalizeModule({ type: kind, order: order, props: kind === 'passenger-message' ? { title: props.text } : type === 'clock' ? {} : props, layout: room.layout }, documentModel.family, order);
        moveAll(room.moves);
        put(added);
        return;
      }
      const layout = Schema.moduleLayoutDefaults(documentModel.family, type), built = Schema.madeFromEmpty(documentModel);
      let sized = (type === 'text' && shows !== 'moving') || type === 'clock' ? sizedLayout(type, layout, 'medium', documentModel.canvas.width / documentModel.canvas.height)
        : type === 'flight-piece' ? pieceBox(shows, 'medium') : shows === 'moving' ? { w: 100 - 2 * SAFE_INSET, h: 6 } : shows === 'later' ? laterBox() : shows === 'line' ? { w: 40, h: 600 / documentModel.canvas.height } : box || LIST_BOX[type] || layout;
      // (a small one still finds room where a medium one would break the rows,
      // or stand on another)
      const less = built && type === 'flight-piece' ? pieceBox(shows, 'small') : null;
      let free = given && given.at ? { x: given.at.x - sized.w / 2, y: given.at.y - sized.h / 2 } : null;
      if (built && !free) [true, false].forEach(function (inRows) {
        free = free || tidyPlace(placed(), sized.w, sized.h, inRows);
        if (free || !less) return;
        free = tidyPlace(placed(), less.w, less.h, inRows);
        if (free) { sized = less; if (props.size) props = Object.assign({}, props, { size: WORD_SIZES['flight-piece'].small }); }
      });
      free = free || freePlace(placed(), sized.w, sized.h, SAFE_INSET);
      put(Schema.normalizeModule({ type: type, order: order, props: props, layout: clampLayout({ x: free.x, y: free.y, w: sized.w, h: sized.h }, true, { type: type }) }, documentModel.family, order));
    };
    if (type === 'image') {
      // (on a check-in screen it stands in the room there is)
      if (given) { place({ src: given.path }, pictureBox(given.shape)); return true; }
      const here = documentModel, add = makesRoom() ? function (path) { place({ src: path }); } : function (path) { shapeOf(path).then(function (shape) { if (view === 'simple' && documentModel === here) place({ src: path }, pictureBox(shape)); }); };
      openAssetPicker(add);
      return;
    }
    if (type === 'logo' && shows === 'other') {
      const here = documentModel;
      openAssetPicker(function (path) {
        shapeOf(path).then(function (shape) { if (view === 'simple' && documentModel === here) place({ src: path }, logoBox(shape, 'medium')); });
      }, '', null, { logo: true, title: 'Choose a logo', line: 'It is for this screen only.' });
      return;
    }
    if (type === 'logo') {
      const own = shows === 'own', here = documentModel, add = function () {
        shapeOf(own ? cloud.kit.logo : logoOfAirport()).then(function (shape) { if (view === 'simple' && documentModel === here) place(own ? { whose: 'own' } : {}, logoBox(shape, 'medium')); });
      };
      // the company has no logo here yet: it is picked first, by who may
      if (own && !cloud.kit.logo && cloud.signedIn && cloud.canChange) { chooseOwnLogo(add); return; }
      add();
      if (own && !cloud.kit.logo) toast(cloud.signedIn ? 'An Admin or a Manager of ' + documentModel.airport.iata + ' chooses the logo.' : 'Sign in to choose your logo.');
      return;
    }
    if (type === 'city-photo') { place({}, photoBox('small')); return; }
    if (type === 'sign') { place(Object.assign({ lockAspect: true }, Schema.followsOneFlight(documentModel.family) ? { fillFrom: Schema.AIRLINE_COLOUR } : {}), signBox('medium')); return; }
    if (type === 'head-piece') { place(Object.assign({ shows: shows }, shows === 'airline' ? airlineNow() ? { airline: airlineNow() } : {} : shows === 'sign' ? {} : { size: WORD_SIZES['head-piece'].medium })); return; }
    // (beside a list of arrivals, the ways of those)
    if (type === 'earth-map') { place(listSides().join() === 'arrivals' ? { direction: 'arrivals' } : {}, photoBox('medium')); return; }
    // an advert too starts from its picture: never an empty block
    if (type === 'advertisement') { openAssetPicker(function (path) { place({ images: [path] }); }); return; }
    if (type === 'flight-piece') {
      // on a flight list, a belt is that of a flight that comes in
      const comes = documentModel.family === 'fids' && Schema.flightFacts('departures').indexOf(shows) === -1;
      place(Object.assign({ shows: shows }, shows === 'logo' || Schema.GATE_FACTS.indexOf(shows) !== -1 ? {} : { size: WORD_SIZES['flight-piece'].medium }, comes ? { direction: 'arrivals' } : {}, local ? { here: true } : {}));
      return;
    }
    if (type === 'claim-table' && documentModel.family === 'fids') { place({ direction: 'arrivals' }); return; }
    if (type === 'text') { place(shows === 'moving' ? Object.assign(newWords(), { moves: 'normal', size: 2 }) : newWords()); return; }
    if (shows === 'later') { place({ later: true }); return; }
    place(type === 'clock' ? { size: WORD_SIZES.clock.medium } : {});
  }

  /* What the airport keeps to start from ----------------------------------- */

  // v24308 - ITS OWN SECTIONS (things kept together, to put on other screens)
  // and ITS OWN TEMPLATES (whole screens). The server keeps both beside the
  // designs (/api/studio/sections, /api/studio/templates): neither is a design,
  // so neither is ever on a TV or on the website, or in the list of designs.
  function readKept() {
    const iata = documentModel.airport.iata;
    return Promise.all(['sections', 'templates'].map(function (kind) {
      return api('GET', '/api/studio/' + kind + '/' + encodeURIComponent(iata)).then(function (answer) {
        if (answer.status !== 200 || iata !== documentModel.airport.iata || !cloud.signedIn) return;
        const items = answer.data.items || {};
        cloud[kind] = Object.keys(items).map(function (id) { return items[id]; }).filter(function (item) { return item && item.id && item.name; }).sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
        showKept(kind);
      });
    }));
  }
  function showKept(kind) {
    if (kind === 'templates') { if (view === 'start') renderTemplates(); return; }
    if (view === 'simple' && !selectedModuleId && !choosing && !pointerState.mode) renderEasyPanel();
  }
  function keptAddress(kind, id) { return '/api/studio/' + kind + '/' + encodeURIComponent(documentModel.airport.iata) + '/' + encodeURIComponent(id); }

  // One window that asks for a name. keep: gives back what went wrong, or ''.
  function askName(title, lead, was, label, keep) {
    const draw = function (typed, error) {
      easyWindow(title, '<p>' + lead + '</p><label class="easy-field"><span>Its name</span><input id="keptName" maxlength="40" autocomplete="off" value="' + escapeHTML(typed) + '"></label>' + errorLine(error), [['Cancel', easyClose], [label, function () {
        const name = $('#keptName').value.replace(/[<>]/g, '').trim();
        if (!name) { draw('', 'Give it a name.'); return; }
        easyBusy('One moment…');
        keep(name).then(function (problem) { if (problem) draw(name, problem); else easyClose(); });
      }, 'go']]);
      $('#keptName').addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); $('#easyDialogBody .easy-go').click(); } });
    };
    draw(was, '');
  }
  function keepSection(section) {
    const iata = documentModel.airport.iata, here = documentModel, parts = inOrder(partsOf(section.id)), canvas = documentModel.canvas;
    askName('Keep this section', 'You then find it under “Add”, on every screen of ' + escapeHTML(iata) + '. The one on this screen stays as it is.', /^Section \d+$/.test(section.name) ? '' : section.name, 'Keep it', function (name) {
      if (pastedPicture({ modules: parts })) return Promise.resolve('One picture in it cannot be kept. Pick that picture again.');
      const id = newId();
      return api('PUT', keptAddress('sections', id), { name: name, family: here.family, canvas: { width: canvas.width, height: canvas.height }, modules: parts }).then(function (answer) {
        if (answer.status !== 200) return plainRefusal(answer, 'It was not kept');
        cloud.sections = [answer.data.item].concat(cloud.sections);
        const kept = documentModel === here && sectionById(section.id);
        if (kept && kept.name !== name) { kept.name = name; saveDraft(); }
        toast('Kept. It is under “Add”, with your sections.');
        return '';
      });
    });
  }
  function keepTemplate() {
    const iata = documentModel.airport.iata, canvas = documentModel.canvas;
    saveDraft();
    if (!onBoard() && !documentModel.modules.length && !canvas.background && !canvas.backgroundImage) { toast('Put something on the screen first.'); return; }
    askName('Keep as a template', 'A copy of this screen, to start other ones from. It stands on the start page, under “Your templates”, and never goes on a TV by itself.', String(documentModel.name || '').slice(0, 40), 'Keep it', function (name) {
      const here = documentModel;
      return readyForCloud(here).then(function (ready) {
        if (!ready) return cloud.error || 'It was not kept.';
        return api('PUT', keptAddress('templates', newId()), { name: name, document: Object.assign({}, here, { id: undefined, set: undefined }) }).then(function (answer) {
          if (answer.status !== 200) return plainRefusal(answer, 'It was not kept');
          const item = answer.data.item;
          if (iata === documentModel.airport.iata) cloud.templates = [item].concat(cloud.templates);
          templatesRead[item.id + '|' + item.updatedAt] = Schema.normalizeDocument(JSON.parse(JSON.stringify(Object.assign({}, here, { id: item.id, name: item.name, set: undefined }))));
          toast('Kept. It is on the start page, under “Your templates”.');
          return '';
        });
      });
    });
  }
  // Another name for one that is kept, or away with it: asked first, and what
  // was made from it stays as it is.
  function keptWindow(kind, id) {
    const item = cloud[kind].find(function (one) { return one.id === id; }), section = kind === 'sections';
    if (!item) return;
    const stays = section ? 'Screens that have it keep theirs.' : 'Screens made from it stay as they are.';
    const change = function () {
      askName('Change its name', stays, item.name, 'Keep it', function (name) {
        return api('PATCH', keptAddress(kind, id), { name: name }).then(function (answer) {
          if (answer.status !== 200) return plainRefusal(answer, 'The name was not kept');
          Object.assign(item, { name: answer.data.item.name });
          showKept(kind);
          return '';
        });
      });
    };
    const remove = function (error) {
      easyWindow('Delete “' + item.name + '”?', '<p>' + stays + ' It is gone from your ' + kind + ' for good.</p>' + errorLine(error), [['Keep it', easyClose], ['Delete', function () {
        easyBusy('Deleting…');
        api('DELETE', keptAddress(kind, id)).then(function (answer) {
          if (answer.status !== 200 && answer.status !== 404) { remove(plainRefusal(answer, 'It was not deleted')); return; }
          cloud[kind] = cloud[kind].filter(function (one) { return one !== item; });
          easyClose(); showKept(kind); toast('Deleted.');
        });
      }, 'bad']]);
    };
    easyWindow(item.name, '<p>' + stays + '</p>', [['Close', easyClose], ['Change its name', change], ['Delete', function () { remove(''); }, 'bad']]);
  }

  /* your sections, in the list "Add" */

  // A thing of a kept section on this screen: what it says and does here, or
  // null where it makes no sense (a gate on the screen of a belt, words about
  // the flight of a gate at a counter). It follows the flight of this screen:
  // the side of a flight is that of its kind, and only on a flight list is it
  // written down.
  function propsHere(module, from) {
    const type = module.type, family = documentModel.family, props = JSON.parse(JSON.stringify(module.props));
    const four = ['text', 'image', 'clock', 'box'], parts = Schema.MODULE_REGISTRY[family].map(function (part) { return part.type; });
    const own = wordsOnly(documentModel) ? [] : (Schema.OPEN_PARTS[family] || []).concat(Schema.madeFromEmpty(documentModel) && family !== 'checkin' ? parts.filter(function (name) { return !!LIST_BOX[name]; }) : parts);
    if (four.concat(own).indexOf(type) === -1) return null;
    if (from !== family && namesOtherFlight(module)) return null;
    delete props.gate;
    if (type === 'flight-piece' || type === 'city-photo' || type === 'earth-map' || type === 'sign') {
      const side = Schema.flightSide(from, props);
      if (family === 'fids' && side === 'arrivals') props.direction = 'arrivals'; else delete props.direction;
      if (type === 'flight-piece' && Schema.flightFacts(Schema.flightSide(family, props), family).indexOf(props.shows) === -1) return null;
    }
    // the later ones of a gate, and the colour of its airline, are of a gate
    if (type === 'flight-table' && props.later && family !== 'gids') return null;
    if (!Schema.followsOneFlight(family)) ['fillFrom', 'surface', 'plate'].forEach(function (key) { if ((props[key] === Schema.AIRLINE_COLOUR || props[key] === Schema.AIRLINE_BRIGHT) && !(type === 'sign' && Schema.hasPieces(family))) delete props[key]; });
    if (type === 'sign' && Schema.signFacts(family).indexOf(Schema.signShows(props)) === -1) props.shows = 'plane';
    // a list of a belt screen is of arrivals without saying so
    if ((type === 'flight-table' || type === 'claim-table') && !props.direction && from === 'bids' && family !== 'bids') props.direction = 'arrivals';
    return props;
  }
  // The things of it that this screen can hold, as they stand on it (as big on
  // a tall screen as on a wide one), and the names of the others.
  function keptHere(item) {
    const canvas = documentModel.canvas, was = item.canvas || canvas, long = Math.max(canvas.width, canvas.height) / Math.max(was.width, was.height);
    const wide = was.width * long / canvas.width, high = was.height * long / canvas.height, out = { parts: [], left: [], same: Math.abs(wide - 1) + Math.abs(high - 1) < 0.001 };
    (item.modules || []).forEach(function (kept, index) {
      const module = Schema.normalizeModule(kept, item.family, index), props = propsHere(module, item.family), at = module.layout;
      if (!props) {
        // (other words of it can stay: these are told apart from them)
        const name = module.type === 'text' ? 'Words about a flight' : partName(module);
        if (out.left.indexOf(name) === -1) out.left.push(name);
        return;
      }
      const letters = lettersOf({ type: module.type, props: props });
      if (letters && Math.abs(wide - 1) > 0.001) props.size = Math.min(Schema.lettersMost(props), Math.max(1, Math.round(letters * wide * 100) / 100));
      const frame = Math.abs(wide - 1) > 0.001 && frameTimes({ type: module.type, props: props }, wide);
      if (frame) props.frame = frame;
      out.parts.push({ id: module.id, type: module.type, order: module.order, section: module.section || '', props: props, layout: { x: at.x * wide, y: at.y * high, w: at.w * wide, h: at.h * high } });
    });
    out.parts = inOrder(out.parts);
    return out;
  }
  function keptOffered() {
    return cloud.sections.map(function (item) { return { item: item, here: keptHere(item) }; }).filter(function (one) { return one.here.parts.length > 0; });
  }
  // a small picture of it: this screen with nothing else on it, cut to the section
  function keptPicture(here) {
    const parts = fittedIn(here.parts, { x: 0, y: 0, w: 100, h: 100 }), box = rowOf(parts), canvas = Object.assign({}, documentModel.canvas);
    delete canvas.backgroundImage;
    const doc = Object.assign({}, documentModel, { canvas: canvas, scenes: [], sections: undefined, modules: parts.map(function (part, index) { return { id: 'kept_' + index, type: part.type, enabled: true, order: index, props: part.props, layout: part.layout }; }) });
    const part = function (value) { return value.toFixed(3) + '%'; };
    // as wide as its shelf, or less, so that a tall one is no higher than it
    const shape = box.w * canvas.width / (box.h * canvas.height);
    return '<span class="easy-shelf"><span class="easy-cut" style="width:min(100%,' + (110 * shape).toFixed(0) + 'px);aspect-ratio:' + shape.toFixed(4) + '">' +
      pictureOf(doc, { editing: true }).replace('style="', 'style="position:absolute;width:' + part(10000 / box.w) + ';left:' + part(-box.x / box.w * 100) + ';top:' + part(-box.y / box.h * 100) + ';') + '</span></span>';
  }
  // the first ones in sight, the rest one click away
  const KEPT_SHOWN = 4;
  function keptList() {
    const offered = keptOffered();
    if (!offered.length) return '';
    const card = function (one) {
      const id = escapeHTML(one.item.id), name = escapeHTML(one.item.name);
      return '<div class="easy-kept"><button type="button" class="easy-kept-put" data-kept="' + id + '">' + keptPicture(one.here) + '<strong>' + name + '</strong></button>' +
        (cloud.canChange ? '<button type="button" class="easy-button easy-dots" data-kept-more="' + id + '" aria-label="Change the name of ' + name + ', or delete it">⋯</button>' : '') + '</div>';
    };
    const cards = function (list) { return '<div class="easy-keeps">' + list.map(card).join('') + '</div>'; };
    return '<div class="easy-add-group easy-yours"><h4>Your sections</h4>' + cards(offered.slice(0, KEPT_SHOWN)) + '</div>' +
      (offered.length > KEPT_SHOWN ? fold('kept', (offered.length - KEPT_SHOWN) + ' more of your sections', cards(offered.slice(KEPT_SHOWN))) : '');
  }
  // One click puts it on: where it stood when that is free here, else in the
  // free place that is found for anything new, smaller where it must be.
  function addKept(id) {
    const one = keptOffered().find(function (item) { return item.item.id === id; });
    if (!one || !roomFor(one.here.parts.length) || !roomForPictures(one.here.parts)) return;
    // (a photo or a colour all over the screen is behind it)
    const there = onPicture(placed()).filter(function (part) { return part.layout.w < 97 || part.layout.h < 97; }), was = rowOf(one.here.parts), edge = one.here.same ? 0 : SAFE_INSET;
    const inside = was.x >= edge - 0.01 && was.y >= edge - 0.01 && was.x + was.w <= 100.01 - edge && was.y + was.h <= 100.01 - edge;
    let parts = one.here.parts;
    if (makesRoom() && roomGivers(placed()).length) {
      const room = checkinRoom(placed(), 'image');
      if (!room) { toast(NO_ROOM); return; }
      moveAll(room.moves);
      parts = fittedIn(parts, room.layout);
    } else if (!inside || there.some(function (part) { return boxesMeet(part.layout, was); })) {
      // a little smaller before it stands on something else
      const most = 100 - SAFE_INSET * 2, whole = Math.min(1, most / was.w, most / was.h);
      let box = null;
      for (let by = whole; !box && by > whole * 0.55; by -= whole * 0.1) {
        const free = tidyPlace(there, was.w * by, was.h * by, true) || tidyPlace(there, was.w * by, was.h * by, false);
        if (free) box = { x: free.x, y: free.y, w: was.w * by, h: was.h * by };
      }
      if (!box) box = Object.assign(freePlace(there, was.w * whole, was.h * whole, SAFE_INSET), { w: was.w * whole, h: was.h * whole });
      parts = fittedIn(parts, box);
    }
    putTogether(parts, one.item.name);
    saveDraft(one.here.left.length ? 'Not for this kind of screen, so left out: ' + one.here.left.join(', ') + '.' : '');
  }

  /* your templates, on the start page */

  const templatesRead = {};
  let templatesShown = '';
  function readTemplate(item) {
    const key = item.id + '|' + item.updatedAt;
    if (templatesRead[key]) return Promise.resolve(templatesRead[key]);
    return api('GET', keptAddress('templates', item.id)).then(function (answer) {
      if (answer.status !== 200 || !answer.data.document) return null;
      templatesRead[key] = wordsToMaps(Schema.normalizeDocument(answer.data.document));
      return templatesRead[key];
    });
  }
  function renderTemplates() {
    const box = $('#easyTemplates'), list = cloud.templates;
    box.hidden = !list.length;
    const html = list.map(function (item) {
      const id = escapeHTML(item.id), name = escapeHTML(item.name), doc = templatesRead[item.id + '|' + item.updatedAt], kind = KINDS.find(function (one) { return one.family === item.family; });
      return '<article class="easy-design"><button type="button" class="easy-picture" data-from="' + id + '" tabindex="-1" aria-hidden="true">' + (doc ? pictureOf(doc) : '<span class="scene-thumb" style="aspect-ratio:16 / 9"></span>') + '</button>' +
        '<div class="easy-about"><h3>' + name + '</h3><p class="easy-status">' + (kind ? escapeHTML(kind.label) : '') + '</p><div class="easy-row"><button type="button" class="easy-button" data-from="' + id + '">Make a screen from it</button>' +
        (cloud.canChange ? '<button type="button" class="easy-button easy-dots easy-at-end" data-template-more="' + id + '" aria-label="Change the name of ' + name + ', or delete it">⋯</button>' : '') + '</div></div></article>';
    }).join('');
    if (html === templatesShown) return;
    templatesShown = html;
    $('#easyTemplateCards').innerHTML = html;
    $$('#easyTemplateCards .scene-thumb').forEach(function (thumb) { Render.fitText(thumb); });
    $$('#easyTemplateCards [data-from]').forEach(function (button) { button.addEventListener('click', function () { makeFrom(button.dataset.from); }); });
    $$('#easyTemplateCards [data-template-more]').forEach(function (button) { button.addEventListener('click', function () { keptWindow('templates', button.dataset.templateMore); }); });
    boardEditor.fill();
    readTemplates();
  }
  // their pictures, read one after another while the start page is open
  let readingTemplates = false;
  function readTemplates() {
    const next = !readingTemplates && view === 'start' && cloud.templates.find(function (item) { return !templatesRead[item.id + '|' + item.updatedAt] && !item.unread; });
    if (!next) return;
    readingTemplates = true;
    readTemplate(next).then(function (doc) {
      readingTemplates = false;
      if (!doc) next.unread = true;   // asked once; pressing it asks again
      renderTemplates(); readTemplates();
    });
  }
  // A new screen from one: a design like any other, kept from its first change.
  function makeFrom(id) {
    const item = cloud.templates.find(function (one) { return one.id === id; });
    if (!item) return Promise.resolve();
    return readTemplate(item).then(function (doc) {
      if (!doc) { toast('That template could not be read just now. Try again.'); return; }
      const made = Schema.normalizeDocument(JSON.parse(JSON.stringify(doc)));
      made.id = newId();
      delete made.set;
      made.status = 'draft';
      made.name = freshName(item.name, yourDesigns().map(function (entry) { return entry.name; }));
      startFresh(made);
      showView('simple');
    });
  }

  /* Put it on a TV -------------------------------------------------------- */

  // What is asked, and what was done: publishing is kept apart from the TV,
  // so a TV that did not take it is asked again without publishing again.
  // (publishedAs, by design: the version and the design as it was then)
  let tv = null;
  const publishedAs = {};

  // (run: the screens of a set, one TV after another, tvSet)
  function putOnTv(send, run) {
    saveDraft();
    tv = { asks: null, asked: 0, words: null, at: 0, code: '', change: null, added: '', error: '', send: send === true, site: undefined, run: run || null, alone: false };
    tvNext();
  }

  // v24310 - A SET GOES ON ITS TVS IN ONE GO: the gate is asked once, then the
  // TV of each screen, one after another. Or this one screen alone, as ever.
  function tvSet(error, typed) {
    const list = setNow(), gate = typed !== undefined ? typed : gateAsked() || ((screensHere() || []).find(function (screen) { return screen.gate && list.some(function (one) { return one.id === screen.design; }); }) || {}).gate || '';
    easyWindow('Put the ' + list.length + ' screens on TVs', '<p>Each screen goes on a TV of its own, one after another.</p><label class="easy-field"><span>At which gate?</span><input id="tvGate" data-first maxlength="5" autocomplete="off" placeholder="4" value="' + escapeHTML(gate) + '"></label>' + errorLine(error),
      [['Cancel', easyClose], ['Only screen ' + documentModel.set.at, function () { tv.alone = true; tvNext(); }], ['Next', function () {
        const asked = $('#tvGate').value.trim().toUpperCase();
        if (!/^[A-Z]?[0-9]{1,3}[A-Z]?$/.test(asked)) { tvSet(asked ? 'A gate looks like 4, A4, C77 or 12B.' : 'Type the gate.', asked); return; }
        tvRunOn({ gate: asked, of: list.length, left: list.map(function (one) { return one.id; }), used: [] });
      }, 'go']]);
  }
  function tvRunOn(run) {
    easyBusy('One moment…');
    openMember(run.left.shift()).then(function (ok) { if (ok) putOnTv(false, run); else easyClose(); });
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
    if (!tv.run && !tv.alone && !tv.send && documentModel.family === 'gids' && setNow().length > 1) { tvSet(''); return; }
    if (!tv.asks) tv.asks = neverChosen(documentModel);
    if (tv.asked < tv.asks.length) { tvAsk(''); return; }
    if (!tv.words) tv.words = missingWords(documentModel);
    if (tv.at < tv.words.length) { tvWords(''); return; }
    const left = missingWords(documentModel);
    if (left.length) { tv.words = left; tv.at = 0; tvWords(''); return; }
    if (tv.send) { tvSend(''); return; }
    easyWindow(siteCan() ? 'Where should it show?' : tvQuestion(), '<p class="easy-line">Looking for the TVs of ' + escapeHTML(airportContext.iata) + '…</p>', [['Cancel', easyClose]]);
    // v24284 — with the copy the TVs play, read here: the window says nothing
    // of a change that there is not (publishedNow, showHere)
    const saved = cloud.docs[documentModel.id];
    Promise.all([loadScreensList(), siteKnown(), liveRead(documentModel.id, saved && saved.published)]).then(function () { if ($('#easyDialog').open) tvWhich(cloud.screens ? '' : 'The list of TVs could not be read. Check the internet, then press Try again.'); });
  }

  // WHAT A CHECK-IN SCREEN HAS TO KNOW FIRST: whose counters, and which ones.
  // Asked when nobody ever said; a part that is not on the screen asks for
  // nothing, and a screen that was published said it then.
  function neverChosen(doc) {
    if (doc.family !== 'checkin') return [];
    const there = function (types) { return doc.modules.filter(function (module) { return module.enabled !== false && types.indexOf(module.type) !== -1; }); };
    const airline = doc.modules.filter(function (module) { return module.enabled !== false && saysAirline(module); }), desks = there(['counter-status']);
    const before = !!(cloud.docs[doc.id] && cloud.docs[doc.id].published);
    // (v24310: the one a template began with is an example, and nobody said it)
    const first = airline.map(function (module) { return module.props.airline; }).find(Boolean) || '', example = !!first && airlineMade(doc.id) === first;
    return (airline.length && !before && (!first || example) && allAirlinesSaid().indexOf(doc.id) === -1 ? ['airline'] : [])
      .concat(desks.length && !desks.every(function (module) { return Render.countersChosen(module.props); }) ? ['counters'] : []);
  }
  // the airline a design of this browser was made with, or ''
  function airlineMade(id) {
    try { return (JSON.parse(madeAs()[id] || '{}').modules || []).map(function (module) { return module.props && module.props.airline; }).find(Boolean) || ''; } catch (error) { return ''; }
  }
  // one window back: the last thing asked for, or out
  function tvBack() {
    while (tv.words && tv.at > 0) {
      tv.at -= 1;
      // what was taken off the screen is not asked for again
      if (moduleById(tv.words[tv.at].module) && wordHome(tv.words[tv.at])) { tvWords(''); return; }
    }
    if (tv.asks && tv.asked > 0) { tv.asked -= 1; tvAsk(''); return; }
    if (tv.alone || tv.run && !tv.run.used.length) { tv.alone = false; tv.run = null; tvSet(''); return; }
    easyClose();
  }
  function tvQuestion() { return tv.run ? 'Which TV for screen ' + documentModel.set.at + '?' : 'Which TV?'; }
  function tvAsk(error, typed) {
    const what = tv.asks[tv.asked];
    const next = function () { saveDraft(); if (view === 'simple') { renderCanvas(); renderEasyPanel(true); } tv.asked += 1; tvNext(); };
    if (what === 'airline') {
      const now = airlineNow() || (allAirlinesSaid().indexOf(documentModel.id) === -1 ? null : '');
      easyWindow('Which airline checks in here?', '<p>The TV shows its flights.</p><label class="easy-field"><span>Airline</span><select id="tvAirline" data-first>' + airlineOptions(now) + '</select></label><p class="easy-line" data-no-flights>' + escapeHTML(noFlightsLine(now)) + '</p>' + errorLine(error), [['Back', tvBack], ['Next', function () {
        const picked = $('#tvAirline').value;
        if (picked === '?' || picked === undefined) { tvAsk('Pick an airline, or All airlines.'); return; }
        asOneHead(function () { inDesign(function () { setAirline(picked); }); });
        next();
      }, 'go']]);
      $('#tvAirline').addEventListener('change', function () { $('#easyDialogBody [data-no-flights]').textContent = noFlightsLine($('#tvAirline').value); });
      return;
    }
    const desks = documentModel.modules.filter(function (module) { return module.type === 'counter-status'; });
    // (v24330: of two signs only the one nobody chose for is asked about, also
    // when this window is opened a second time)
    // (and one that staff hid stays hidden, and is not asked about)
    const seen = onPicture(desks);
    if (!tv.desks) tv.desks = seen.filter(function (module) { return !Render.countersChosen(module.props); }).map(function (module) { return module.id; });
    const mine = desks.filter(function (module) { return tv.desks.indexOf(module.id) !== -1; }), asked = (mine.length ? mine : seen.length ? seen : desks).sort(function (a, b) { return a.layout.y - b.layout.y || a.layout.x - b.layout.x; });
    const said = asked.filter(function (module) { return Render.countersChosen(module.props); }).map(function (module) { return countersOf(module.props); });
    const now = typed || (said.length ? { from: Math.min.apply(null, said.map(function (range) { return range.from; })), to: Math.max.apply(null, said.map(function (range) { return range.to; })) } : { from: '', to: '' });
    const field = function (id, label, value) { return '<label class="easy-field"><span>' + label + '</span><input type="number" min="1" max="99" inputmode="numeric" id="' + id + '" value="' + value + '"></label>'; };
    const shared = asked.length > 1 ? '<p class="easy-line">Your ' + asked.length + ' signs share them.</p>' : '';
    easyWindow('Which counters?', '<p>For one counter, type only the first.</p>' + shared + '<div class="easy-two">' + field('tvFrom', 'From counter', now.from) + field('tvTo', 'To counter', now.to) + '</div>' + errorLine(error) +
      '<div class="easy-row"><button type="button" class="easy-button" data-tv="none">Show no counters</button></div>', [['Back', tvBack], ['Next', function () {
      const from = $('#tvFrom').value.trim(), to = $('#tvTo').value.trim();
      if (!from && !to) { tvAsk('Type the number of a counter, or show none.'); return; }
      const range = counterRange(from || to, to || from);
      if (range.cut) { tvAsk('One screen shows 12 counters at most.', range); return; }
      const many = range.to - range.from + 1, share = Math.min(many, asked.length);
      inDesign(function () { asked.forEach(function (module, index) {
        // (fewer counters than signs: the last ones have none to say)
        module.enabled = index < share;
        if (index >= share) return;
        const from = range.from + Math.floor(index * many / share), to = range.from + Math.floor((index + 1) * many / share) - 1;
        commitProp(module, 'counterFrom', from); commitProp(module, 'counterTo', to); commitProp(module, 'counters', null);
        commitProp(module, 'closedCounters', (module.props.closedCounters || []).map(Number).filter(function (number) { return number >= from && number <= to; }));
      }); });
      next();
    }, 'go']]);
    $('#easyDialogBody [data-tv="none"]').addEventListener('click', function () { asked.forEach(function (module) { module.enabled = false; }); next(); });
  }
  // in the design itself, not in the look that is being changed
  function inDesign(run) { inLook('default', run); }
  // as if this look (its id) were the one being changed
  function inLook(id, run) {
    const state = selectedScene;
    selectedScene = id;
    try { run(); } finally { selectedScene = state; }
  }

  // where the words of a missing item are written: the part, or a look of it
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
    const look = item.scene ? 'In “' + escapeHTML(lookName(documentModel.scenes.find(function (scene) { return scene.id === item.scene; }))) + '”. ' : '';
    const takeOff = function () {
      if (item.scene) delete home[item.prop];
      else if (module.type === 'text' || module.type === 'image') { documentModel.modules = documentModel.modules.filter(function (other) { return other.id !== module.id; }); Schema.tidySections(documentModel); }
      else delete home[item.prop];
      if (selectedModuleId && !selectedModule()) selectedModuleId = null;
      next();
    };
    if (item.prop === 'src') {
      easyWindow('A picture is missing' + count, '<p>' + look + 'Choose one, or take it off the screen.</p>' + (home.src ? '<p class="easy-preview"><img src="' + escapeHTML(home.src) + '" alt=""></p>' : '') + errorLine(error) +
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
    easyWindow('Some words are missing' + count, '<p>' + look + 'This screen shows ' + languageNames(Render.languagesOf(documentModel)) + '. Fill in what is missing, or pick a ready message.</p>' +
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
    const row = wallOf(screen), place = row.length ? ', TV ' + (row.indexOf(screen) + 1) + ' of ' + row.length : '';
    if (screen.design === id) return 'Shows this design now' + place;
    if (screen.design) return 'Shows “' + (cloud.docs[screen.design] || { name: 'another design' }).name + '” now';
    // a check-in TV has no board of its own, and a TV added a moment ago still shows its code
    if (screen.board === 'checkin' || tv && tv.added === screen.code) return 'Nothing on it yet';
    // v24283 — with no design of its own, the board of the airport on the website
    const site = (cloud.boardDesigns || {})[screen.board];
    if (site) return site === id ? 'Shows this design now, from the website' : 'Shows “' + (cloud.docs[site] || { name: 'the website board' }).name + '” now, from the website';
    return 'Shows ' + normalWords(screen) + ' now';
  }

  function alsoSays(names) { return names.join(', ') + (names.length === 1 ? ' shows' : ' show') + ' this design too, and ' + (names.length === 1 ? 'changes' : 'change') + ' with it.'; }
  function tvWhich(error) {
    tv.error = error || '';
    const id = documentModel.id, family = documentModel.family;
    // (a TV that took another screen of the set a moment ago is not asked about again)
    const all = (screensHere() || []).filter(function (screen) { return !tv.run || tv.run.used.indexOf(screen.code) === -1; });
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
    // (v24310: the screens of a set all go to the gate that was asked once)
    const moves = picked && tv.run && picked.board === family && picked.gate !== tv.run.gate ? [picked.name, picked.gate ? 'is at gate ' + picked.gate + ' now.' : 'has no gate of its own now.', 'It goes to gate ' + tv.run.gate + '.'].join(' ') : '';
    const notes = (picked && picked.board !== family ? '<p class="easy-line">' + escapeHTML(picked.name + ' ' + showsNow(picked, id).replace(/^S/, 's').replace(/^N/, 'has n')) + '. It changes to this design.</p>' : '') +
      (moves ? '<p class="easy-line">' + escapeHTML(moves) + '</p>' : '') +
      (picked && picked.design !== id && wallOf(picked).length ? '<p class="easy-line">It is side by side with other TVs now. They close up without it.</p>' : '') +
      (picked && also.length ? '<p class="easy-line">' + escapeHTML(alsoSays(also)) + '</p>' : '');
    easyWindow(site ? 'Where should it show?' : tvQuestion(), siteRow + (site && (mine.length || cloud.screens) ? '<p class="easy-line">Or on one TV:</p>' : '') +
      (mine.length ? '<div class="easy-list">' + mine.map(row).join('') + '</div>' : cloud.screens ? '<p class="easy-line">No TV of ' + escapeHTML(airportContext.iata) + ' shows ' + (family === 'checkin' ? 'check-in' : SHOWS[family] || 'this') + ' yet.</p>' : '') +
      (others.length ? '<details class="easy-others"' + (picked && picked.board !== family ? ' open' : '') + '><summary>Use a TV that shows something else</summary><div class="easy-list">' + others.map(row).join('') + '</div></details>' : '') +
      '<div class="easy-row"><button type="button" class="easy-button" data-tv="add">＋ Add a new TV</button>' + (wallCan(mine) ? '<button type="button" class="easy-button" data-tv="wall">' + WALL_TITLE + '</button>' : '') + '<button type="button" class="easy-button" data-tv="here">Just show it on this computer</button>' +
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
      // a TV that becomes a gate screen is asked which gate (said already for a set)
      if (!tv.run && screen.board !== family && family === 'gids') { tvAdd({ code: screen.code, name: screen.name, gate: screen.before ? screen.before.gate : '', belt: '', known: true }, ''); return; }
      tvWhich('');
      const now = $('#easyDialogBody [data-tv-code="' + tv.code + '"]');
      if (now) now.focus();
    }); });
    $('#easyDialogBody [data-tv="add"]').addEventListener('click', function () { tvAdd({ code: '', name: '', gate: '', belt: '' }, ''); });
    $('#easyDialogBody [data-tv="here"]').addEventListener('click', showHere);
    if (wallCan(mine)) $('#easyDialogBody [data-tv="wall"]').addEventListener('click', openWall);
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
      (tv.run ? '<p class="easy-line">It goes to gate ' + escapeHTML(tv.run.gate) + '.</p>' : family === 'gids' ? '<label class="easy-field"><span>Gate number</span><input id="easyGate"' + (fields.known ? ' data-first' : '') + ' maxlength="5" autocomplete="off" placeholder="4" value="' + escapeHTML(fields.gate) + '"></label><p class="easy-line">Empty: the TV picks a gate.</p>' : '') +
      (family === 'bids' ? '<label class="easy-field"><span>Belt number</span><input id="easyBelt" maxlength="7" autocomplete="off" placeholder="2" value="' + escapeHTML(fields.belt) + '"></label><p class="easy-line">Empty: every belt.</p>' : '') +
      errorLine(error) + '<div class="easy-foot"><button type="button" class="easy-button" id="easyNewBack">Back</button><button type="submit" class="easy-button easy-go">' + (fields.known ? 'Use this TV' : 'Add this TV') + '</button></div></form>');
    $('#easyNewBack').addEventListener('click', function () { if (fields.known) tv.code = ''; tvWhich(''); });
    $('#easyNewTv').addEventListener('submit', function (event) {
      event.preventDefault();
      const value = function (selector) { const node = $(selector); return node ? node.value.trim() : ''; };
      const sent = { code: value('#easyCode').toUpperCase().replace(/[^A-Z0-9]/g, ''), name: value('#easyTvName'), gate: tv.run ? tv.run.gate : value('#easyGate').toUpperCase(), belt: value('#easyBelt').toUpperCase(), known: fields.known };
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
    // v24284 — the copy of the server, read before the window of the TVs
    // (tvNext): a design sent from another browser, and the same here, is not
    // sent again as one more version of the same (the server keeps five)
    const sent = copyOf('live', id, live.version);
    if (sent && asDrawn(sent) === asDrawn(documentModel)) return true;
    const copy = readPublished()[id];
    const plain = function (doc) { return snapshotOf(Schema.normalizeDocument(JSON.parse(JSON.stringify(doc)))); };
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
      const body = { name: name, airport: iata, board: family, gate: family === 'gids' ? (tv.run ? tv.run.gate : tv.change ? change.gate : same ? screen.gate : '') : '', design: id };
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

  /* TVs side by side: one list, or one picture, over several TVs (v24321) --- */

  // TVs that hang side by side share one list: the first has the first flights,
  // the next one goes on from there. They are pressed in order, from left to
  // right, and sent in one piece. wallRow: the row the window is about; a TV of
  // it that is pressed out is on its own again. Another row is not touched,
  // and when it loses a TV to this one it closes up.
  const WALL_TITLE = 'TVs side by side', WALL_MOST = 8;
  let wallPick = [], wallRow = [];
  function wallList(module) { return (module.type === 'flight-table' || module.type === 'claim-table') && !(module.props && module.props.later); }
  function spreads(module) { return (module.type === 'advertisement' || module.type === 'image') && !!module.props && module.props.spread === true; }
  // whether the screen has such a part, in its usual look or in another
  function wallHas(test) {
    return ['default'].concat(looksOf(documentModel).map(function (look) { return look.id; })).some(function (id) {
      return Render.effectiveModules(documentModel, id).some(function (module) { return module.enabled !== false && test(module); });
    });
  }
  function wallCan(mine) {
    return !tv.run && !onBoard() && (documentModel.family === 'fids' || documentModel.family === 'bids') && mine.length > 1 && (wallHas(wallList) || wallHas(spreads));
  }
  function wallTvs() { return (screensHere() || []).filter(function (screen) { return screen.board === documentModel.family; }); }
  function wallTv(code) { return wallTvs().find(function (screen) { return screen.code === code; }); }
  // the row of this design a TV stands in
  function tvRowOf(screen) { return screen && screen.design === documentModel.id ? wallOf(screen).map(function (one) { return one.code; }) : []; }
  function openWall() {
    const rows = wallTvs().map(tvRowOf).filter(function (row, index, all) { return row.length && all.findIndex(function (one) { return one[0] === row[0]; }) === index; });
    wallRow = tvRowOf(wallTv(tv.code));
    if (!wallRow.length && rows.length === 1) wallRow = rows[0];
    wallPick = wallRow.slice();
    wallWindow('');
  }
  function wallWindow(error) {
    easyWindow(WALL_TITLE, '<p>Press 2 to ' + WALL_MOST + ' TVs in order, from left to right.</p><div class="easy-list easy-tvs easy-wall" role="group" aria-label="TVs">' + wallTvs().map(function (screen) {
      return '<button type="button" class="easy-choice" data-wall-tv="' + escapeHTML(screen.code) + '"><b class="easy-place" role="img"></b><strong>' + escapeHTML(screen.name) + '</strong><small>' + escapeHTML(showsNow(screen, documentModel.id)) + '</small></button>';
    }).join('') + '</div><p class="easy-line easy-under">' + [wallHas(wallList) ? 'The first TV shows the first flights, the next one goes on.' : '', wallHas(spreads) ? 'Each TV shows its piece of the picture.' : ''].filter(Boolean).join(' ') + ' Use TVs of the same shape.</p><div id="easyWallMore" aria-live="polite"></div>' + errorLine(error),
    [['Back', function () { tvWhich(''); }], ['Put it on the TVs', wallSend, 'go']]);
    $$('#easyDialogBody [data-wall-tv]').forEach(function (button) { button.addEventListener('click', function () {
      const code = button.dataset.wallTv, at = wallPick.indexOf(code), row = tvRowOf(wallTv(code));
      // the first one that is pressed brings the other row it stands in
      if (at === -1 && !wallPick.length && row.length && row.indexOf(wallRow[0]) === -1) { wallRow = row; wallPick = row.slice(); }
      else if (at !== -1) wallPick.splice(at, 1);
      else if (wallPick.length < WALL_MOST) wallPick.push(code);
      wallShown();
    }); });
    wallShown();
  }
  function wallApart() { return wallPick.length < 2 && wallRow.length > 0 && wallPick.every(function (code) { return wallRow.indexOf(code) !== -1; }); }
  // those of the row that are pressed out of it (none of the row pressed: this is another row)
  function wallOut() {
    if (wallApart()) return wallRow.slice();
    return wallPick.some(function (code) { return wallRow.indexOf(code) !== -1; }) ? wallRow.filter(function (code) { return wallPick.indexOf(code) === -1; }) : [];
  }
  function wallNames(codes) { return namesOf(codes.map(function (code) { return (wallTv(code) || { name: code }).name; })); }
  function wallWhole(codes) { return wallNames(codes) + (codes.length === 1 ? ' shows all of it' : ' each show all of it'); }
  function wallShown() {
    const out = wallOut(), few = wallPick.length < 2, apart = wallApart(), told = [];
    $$('#easyDialogBody [data-wall-tv]').forEach(function (button) {
      const at = wallPick.indexOf(button.dataset.wallTv), place = button.querySelector('.easy-place');
      button.setAttribute('aria-pressed', String(at !== -1));
      place.textContent = at === -1 ? '' : String(at + 1);
      place.setAttribute('aria-hidden', String(at === -1));
      place.setAttribute('aria-label', at === -1 ? '' : 'TV ' + (at + 1) + ' from the left.');
    });
    if (out.length) told.push(wallWhole(out) + ' then.');
    if (!few) {
      const also = wallTvs().filter(function (screen) { return screen.design === documentModel.id && wallPick.concat(out).indexOf(screen.code) === -1; }), hours = wallPick.map(function (code) { return JSON.stringify((wallTv(code) || {}).hours); });
      if (also.length) told.push(alsoSays(also.map(function (screen) { return screen.name; })));
      if (hours.some(function (one) { return one !== hours[0]; })) told.push('Their hours are different, so all of them stay on.');
      if (wallPick.length === WALL_MOST) told.push(WALL_MOST + ' TVs are the most.');
    }
    $('#easyWallMore').innerHTML = told.map(function (line) { return '<p class="easy-line">' + escapeHTML(line) + '</p>'; }).join('');
    const go = $('#easyDialogBody .easy-foot .easy-go');
    go.textContent = !few ? 'Put it on these ' + wallPick.length + ' TVs' : apart ? 'Each TV on its own' : 'Pick 2 TVs or more';
    go.disabled = few && !apart;
  }
  // the window again over the list as it is now: a TV that left it is not in it
  function wallAgain(error) {
    const again = function () { wallAgain(error); };
    loadScreensList().then(function () {
      if (!cloud.screens) { hoursNoAnswer(again); return; }
      wallPick = wallPick.filter(wallTv);
      // (what is left of the row: somebody else can have put a TV of it in another)
      const first = wallRow.find(function (code) { return tvRowOf(wallTv(code)).length; }), row = first ? tvRowOf(wallTv(first)) : [];
      wallRow = wallRow.filter(function (code) { return row.indexOf(code) !== -1; });
      wallWindow(error);
    });
  }
  function wallSend() {
    const id = documentModel.id, out = wallOut(), row = wallPick.length < 2 ? [] : wallPick.slice(), belts = row.map(function (code) { return (wallTv(code) || {}).belt; });
    if (belts.some(function (belt) { return belt !== belts[0]; })) { wallWindow('These TVs are at different belts, so they share no list.'); return; }
    easyBusy('Putting it on the TVs…');
    (row.length ? publishOnce() : Promise.resolve(true)).then(function (ok) {
      if (!ok) { notPublished(wallWindow); return; }
      return apiNow('PUT', '/api/screen-wall/' + encodeURIComponent(airportContext.iata), { design: id, screens: row, apart: out }).then(function (answer) {
        if (answer.status === 401) { hoursNoAnswer(function () { wallAgain(''); }); return; }
        if (answer.status !== 200) { wallAgain((row.length ? 'The design is saved. ' : '') + plainRefusal(answer, 'The TVs did not take it')); return; }
        cloud.screens.forEach(function (screen) { if (answer.data.screens[screen.code]) Object.assign(screen, tvLine(screen.code, answer.data.screens[screen.code])); });
        easyWindow('Done', '<p class="easy-done">' + escapeHTML(row.length ? wallNames(row) + ' show it together' : wallWhole(out)) + ' within about a minute.</p>' +
          (row.length ? '<p class="easy-line">If one goes off, the others close up within three minutes.</p>' : '') +
          (row.length && out.length ? '<p class="easy-line">' + escapeHTML(wallWhole(out)) + '.</p>' : ''), [['Close', function () { easyClose(); if (view === 'start') renderStart(); }, 'go']]);
      });
    });
  }

  // where a published design is looked at: the board itself (a gate at its
  // gate), or the player for the kinds that the Studio draws
  function playAddress(id, family, base, gate, belt) {
    const asked = '?ap=' + encodeURIComponent(airportContext.iata) + '&design=' + encodeURIComponent(id);
    if (base !== 'board' || Boards.FAMILIES.indexOf(family) === -1) return 'player.html' + asked + (family === 'gids' && gate ? '&gate=' + encodeURIComponent(gate) : family === 'bids' && belt ? '&belt=' + encodeURIComponent(belt) : '');
    return '../' + family + asked + (family === 'gids' && gate ? '&gate=' + encodeURIComponent(gate) : '');
  }
  function lookAddress(gate, belt) { return playAddress(documentModel.id, documentModel.family, documentModel.base, gate, belt); }
  // the gate of the board the Studio was opened from, or ''
  function gateAsked() {
    const asked = new URLSearchParams(location.search), gate = String(asked.get('gate') || '').toUpperCase();
    return asked.get('from') === 'gids' && /^[A-Z]?[0-9]{1,3}[A-Z]?$/.test(gate) ? gate : '';
  }

  // Done, with the way back beside it: the TV's line from before, its gate,
  // its belt and its choices, and the name it had.
  function tvDone(screen, name) {
    const close = function () { easyClose(); if (view === 'start') renderStart(); };
    // (the next screen of the set, or all of them done)
    const run = tv.run, title = !run ? 'Done' : run.left.length ? 'Screen ' + documentModel.set.at + ' is done' : 'All ' + run.of + ' screens are done';
    if (run) run.used.push(screen.code);
    const foot = run && run.left.length ? [['Stop here', close], ['Next screen', function () { tvRunOn(run); }, 'go']] : [['Close', close, 'go']];
    const draw = function (error) {
      easyWindow(title, '<p class="easy-done">' + escapeHTML(screen.name) + ' shows it within about a minute.</p>' +
        // v24283 — there is one published copy: the website shows it as it is now, too
        (onWebsite(documentModel.id) ? '<p class="easy-line">So does the website.</p>' : '') +
        (tv.added === screen.code ? '<p class="easy-line">If the TV still shows a code, it must be ' + escapeHTML(screen.code) + '.</p>' : '') + errorLine(error) +
        '<div class="easy-row"><a class="easy-button" href="' + escapeHTML(lookAddress(screen.gate, screen.belt)) + '" target="_blank" rel="noopener">Look at it</a><button type="button" class="easy-button" data-tv="back">' +
        ((screen.before || screen).board === 'checkin' ? 'Show the flight list instead' : 'Put the normal board back') + '</button></div>', foot);
      $('#easyDialogBody [data-tv="back"]').addEventListener('click', function () {
        easyBusy('Close');
        putNormalBack(screen, name).then(function (problem) { if (problem) draw(problem); else offDone(screen); });
      });
    };
    draw('');
  }

  // On this computer: the player in a new tab, with the real flights. The tab
  // opens with the click, or the browser would stop it, and then gets its page.
  // It shows what was sent, and so do the TVs that have this design and the
  // website board when it is that: with a change that they do not show yet,
  // that is asked first.
  // (the copy on the TVs was read before this window was drawn, tvNext: the
  // tab must open with the press, so nothing is waited for here; a copy that
  // could not be read is asked about, to be safe)
  function showHere(sure) {
    const id = documentModel.id, on = sure === true || publishedNow(id) ? [] : changesWith(id);
    if (on.length) {
      easyWindow(tvsWith(id).length ? 'A TV shows this design too' : 'The website shows this design too', '<p>' + escapeHTML(namesOf(on)) + (on.length === 1 ? ' still shows' : ' still show') + ' the earlier version. To show the change here, it is sent there too.</p>' + alsoLine(id),
        [['Back', function () { tvWhich(''); }], ['Only look', function () { easyClose(); if (view !== 'simple') showView('simple'); openLivePreview(); }], ['Send the change and show it', function () { showHere(true); }, 'go']]);
      return;
    }
    const tab = window.open('', '_blank');
    easyBusy('Wait…');
    publishOnce().then(function (ok) {
      if (!ok) { if (tab) tab.close(); notPublished(tvWhich); return; }
      if (!tab) { tvWhich('The browser stopped the new tab. Allow new tabs for this page, then try again.'); return; }
      try { tab.opener = null; } catch (error) {}
      tab.location.href = new URL(lookAddress(gateAsked()), location.href).href;
      easyWindow('It is in the new tab', '<p>For the whole screen, press F11 there. On a Mac, press Control, Command and F.</p>', [['Close', function () { easyClose(); if (view === 'start') renderStart(); }, 'go']]);
    });
  }

  /* Put together ---------------------------------------------------------- */

  function wireEasyWay() {
    $('#easyLeave').addEventListener('click', function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      leaveStudio();
    });
    $('#easyAccount').addEventListener('click', accountClick);
    $('#easyAlarm').addEventListener('click', openAlarm);
    $('#easyHours').addEventListener('click', openHours);
    setInterval(function () { if (cloud.signedIn && !document.hidden) readAlarm(); }, ALARM_MS);
    $('#easyEmergency').addEventListener('click', function () { makeNew('emergency'); });
    $('#easyBlank').addEventListener('click', askPurpose);
    $('#easyHome').addEventListener('click', goStart);
    $('#easyName').addEventListener('change', function () { saveDraft(); this.value = documentModel.name; });
    $('#easyName').addEventListener('keydown', function (event) { if (event.key === 'Enter') this.blur(); });
    $('#easyUndo').addEventListener('click', undo);
    $('#easyRedo').addEventListener('click', redo);
    $('#easyFull').addEventListener('click', openLivePreview);
    $('#easyPutOn').addEventListener('click', putOnTv);
    $('#easyKeep').addEventListener('click', keepTemplate);
    $('#easySet').addEventListener('click', function (event) {
      const button = event.target.closest('[data-member]'), id = button && button.dataset.member;
      if (id) openMember(id).then(function () { const again = $$('#easySet [data-member]').find(function (node) { return node.dataset.member === id; }); if (again) again.focus({ preventScroll: true }); });
    });
    $('#easyChooseDone').addEventListener('click', doneChoosing);
    $('#easyChooseStop').addEventListener('click', stopChoosing);
    // under the picture: the look that is changed, and the language to look at
    $('#easyUnder').addEventListener('click', function (event) {
      const button = event.target.closest('[data-choice]');
      if (!button) return;
      const name = button.dataset.choice, value = button.dataset.value;
      if (name === 'look') pickLook(value); else if (name === 'moment') lookAtMoment(value); else { previewLanguage = value; renderCanvas(); }
      const again = $$('#easyUnder [data-choice="' + name + '"]').find(function (node) { return node.dataset.value === value; });
      if (again) again.focus();
    });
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
    // one that cannot be opened (a kind of screen that is gone) leaves the address
    if (cloud.docs[id]) { openDesign(id).then(function (ok) { if (!ok && view === 'start') nameAddress(''); }); return; }
    nameAddress('');
    toast(cloud.signedIn ? 'That design is not here any more.' : 'Sign in to open that design.');
  }

  /* ── Wiring ────────────────────────────────────────────────────────── */

  function moduleDoubleClick(module) {
    // (the browser marks the word under a double click, and the window it opens comes on top of it)
    const marked = window.getSelection && window.getSelection();
    if (marked && marked.removeAllRanges) marked.removeAllRanges();
    if (module.id !== selectedModuleId) selectModule(module.id);
    if (module.type === 'image') {
      openAssetPicker(function (path) { commitProp(module, 'src', path); renderCanvas(); renderEasyPanel(); saveDraft(); });
      return;
    }
    const picked = effectiveModuleById(module.id) || module;
    if (isOwnLogo(picked) && !picked.props.src && cloud.signedIn && cloud.canChange) { chooseOwnLogo(); return; }
    if (module.type === 'logo') { chooseLogoHere(module); return; }
    if (mayOwnRow(effectiveModuleById(module.id) || module)) { openRow(); return; }
    const words = $('#easyPanel textarea, #easyPanel select');
    if (words) { words.focus(); if (words.select) words.select(); }
  }

  /* ── A PICTURE DROPPED ON THE SCREEN (v24324) ──────────────────────────
     On a picture or a logo it takes its place, in a Colour box it stands behind
     what is there, and anywhere else it is one more picture. What covers most of
     the screen is its background: on that it is one more picture too. */
  function dropPlace(event) {
    const element = event.target.closest && event.target.closest('#studioCanvas .canvas-module'), module = element && effectiveModuleById(element.dataset.moduleId);
    // (beside a message that always shows, the parts have the room above it)
    const area = ($('#studioCanvas .cm-room') || $('#studioCanvas')).getBoundingClientRect(), at = (module && spotIn(element, event)) || { x: (event.clientX - area.left) / area.width * 100, y: (event.clientY - area.top) / area.height * 100 };
    const whole = module && module.layout.w * module.layout.h > 6000, kind = module && !whole && !isThin(module) && ['image', 'logo', 'box'].indexOf(module.type) !== -1 ? module.type : '';
    return { kind: kind, module: kind ? module : null, at: at, says: kind === 'box' ? 'Drop it here: into this box' : kind ? 'Drop it here: in place of this one' : 'Drop it here: one more picture' };
  }
  function hasFiles(event) { return !!event.dataTransfer && Array.prototype.indexOf.call(event.dataTransfer.types || [], 'Files') !== -1; }
  function mayDrop() { return view === 'simple' && !onBoard() && !choosing && !anyWindowOpen(); }
  function sayDrop(place) {
    let hint = $('#studioDrop');
    if (!hint) { hint = document.createElement('p'); hint.id = 'studioDrop'; hint.className = 'easy-drop'; $('.canvas-area').appendChild(hint); }
    hint.hidden = !place;
    if (place && hint.textContent !== place.says) hint.textContent = place.says;
    pointTo(place && place.module ? place.module.id : '');
  }
  function onDragOver(event) {
    if (!hasFiles(event)) return;
    // (let go beside the screen, the browser would leave the Studio and open it)
    event.preventDefault();
    const over = mayDrop() && event.target.closest && event.target.closest('#studioCanvas');
    event.dataTransfer.dropEffect = over ? 'copy' : 'none';
    sayDrop(over ? dropPlace(event) : null);
  }
  function onDropped(event) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    const over = mayDrop() && event.target.closest && event.target.closest('#studioCanvas'), place = over ? dropPlace(event) : null, files = event.dataTransfer.files, file = files[0];
    sayDrop(null);
    if (place && file) sendToScreen(files, place);
  }
  // (at: null where it was pasted: it stands where there is room)
  function sendToScreen(files, place) {
    const file = files[0];
    if (!place.module && !roomFor(1)) return;
    if (!place.module && noRoomFor('image')) { toast(NO_ROOM); return; }
    if (place.kind === 'box' && !roomBehind(place.module)) return;
    const screen = documentModel.id, look = selectedScene, more = files.length > 1;
    if (keepTimer) saveDraft();
    const own = { step: historySnapshot, off: false, undone: false };
    place.presses = presses;
    coming.push(own); updateHistoryButtons();
    toast('Sending the picture…');
    Promise.all([uploadPicture(file, fileName(file), place.kind === 'logo' ? 'airport-logo' : 'background'), PICTURE_TYPES.test(file.type) ? fileShape(file) : 0]).then(function (sent) {
      if (!sent[0]) return;
      return handFree().then(function () {
        if (own.off) return;
        // (another screen or look by now: it is not put on what nobody meant.
        // And what staff took back stays in the hand of Redo)
        if (own.undone && historyRedo.length || view !== 'simple' || onBoard() || documentModel.id !== screen || selectedScene !== look) { toast('The picture is with your pictures. It is not on the screen.'); return; }
        if (putDropped(place, sent[0], sent[1])) toast(more ? 'The first one is on the screen. Drop them one by one.' : 'The picture is on the screen.');
      });
    }).finally(function () { coming.splice(coming.indexOf(own), 1); updateHistoryButtons(); });
  }
  // while something is pulled, nothing else is changed
  // (on the picture or anywhere else, as a slider of the panel)
  let held = false, presses = 0;
  function handFree() { return held || pointerState.mode || rowPress ? new Promise(function (go) { setTimeout(go, 100); }).then(handFree) : Promise.resolve(); }
  // the picture that was sent, put where it was let go; who went on with
  // something else by then keeps that in hand. Is it on?
  function putDropped(place, path, shape) {
    const its = place.module && effectiveModuleById(place.module.id), module = its && its.enabled !== false ? moduleById(its.id) : null;
    const quiet = presses !== place.presses || !!choosing || !!rowNow() || isField(document.activeElement);
    // (words typed until now are a step of their own; the other ones that are on their way come after this)
    if (keepTimer) saveDraft();
    const before = historySnapshot, on = putOne(place, module, path, shape, quiet);
    coming.forEach(function (one) { if (one.step === before) one.step = historySnapshot; });
    return on;
  }
  function putOne(place, module, path, shape, quiet) {
    if (!module) return easyAdd('image', '', { path: path, at: place.at, shape: shape, quiet: quiet });
    if (place.kind === 'box') { if (!roomBehind(module)) return false; setBehind(module, path); } else commitProp(module, 'src', path);
    if (!quiet) selectedModuleId = module.id;
    renderCanvas(); panelAgain(); saveDraft();
    return true;
  }

  // a button of the mouse or a finger that is down, anywhere on the page
  // (a menu of the system can swallow the letting go: a move without it tells)
  const letGo = function () { setTimeout(function () { held = false; }, 0); };
  document.addEventListener('pointerdown', function (event) { presses += 1; held = event.button === 0; }, true);
  document.addEventListener('pointermove', function (event) { if (held && !event.buttons) held = false; }, true);
  document.addEventListener('pointerup', letGo, true);
  document.addEventListener('pointercancel', letGo, true);
  document.addEventListener('keydown', function () { presses += 1; }, true);
  document.addEventListener('input', function (event) { typedNumber = event.target.type === 'number' ? event.target : null; }, true);
  document.addEventListener('change', function () { typedNumber = null; panelIfWaiting(); });
  document.addEventListener('compositionstart', function () { makingLetter = true; });
  document.addEventListener('compositionend', function () { makingLetter = false; panelIfWaiting(); });

  const canvasElement = $('#studioCanvas');
  document.addEventListener('copy', onCopied);
  document.addEventListener('paste', onPasted);
  canvasElement.addEventListener('contextmenu', onCanvasMenu);
  document.addEventListener('dragover', onDragOver);
  document.addEventListener('drop', onDropped);
  document.addEventListener('dragleave', function (event) { if (!event.relatedTarget) sayDrop(null); });
  canvasElement.addEventListener('pointerdown', onCanvasPointerDown);
  canvasElement.addEventListener('pointermove', onCanvasPointerMove);
  canvasElement.addEventListener('pointerup', onCanvasPointerUp);
  canvasElement.addEventListener('pointercancel', onCanvasPointerUp);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keydown', onEscape);
  // the renderer says "resize" too when the record of the airport came in: the
  // small pictures take it, and the panel its two languages
  window.addEventListener('resize', function () {
    if (view === 'start') { drawCheckinPictures(); return; }
    renderCanvas();
    const pair = $('#easyPanel').dataset.pair;
    if (pair && !onBoard() && pair !== checkinPair(documentModel).join()) renderEasyPanel();
  });
  // what was fitted before the fonts came in is fitted again with them: the
  // canvas, the small pictures of the start page and an open full-screen
  // preview, as each font arrives (the player does the same, studio-player.js)
  const refitAll = function () {
    Render.fitText($('#studioCanvas'));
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
  setInterval(function () {
    if (!pointerState.mode && view !== 'start') { renderCanvas(); sayAdverts(); }
  }, 30000);
  // v24238 — a table's next page or an ad's next picture, as on the TV,
  // drawn when it changes (Render.turnOf), not on every tick
  let turnsShown = '';
  setInterval(function () {
    if (pointerState.mode || view === 'start') return;
    const modules = Render.effectiveModules(documentModel, selectedScene);
    const context = { family: documentModel.family, airport: documentModel.airport, rows: { departures: baseRows('departures'), arrivals: baseRows('arrivals') }, nowMs: Date.now(), flightNowMs: exampleClock(), scene: selectedScene, gateMoves: movedExample() };
    const turns = modules.map(function (module) { return Render.turnOf(module, context); }).join('|');
    const always = turns + '|' + Render.alwaysTurn(documentModel, context);
    if (always === turnsShown) return;
    turnsShown = always;
    renderCanvas();
    sayAdverts();
  }, 2000);
  historySnapshot = documentSnapshot();
  startBoardEditor();
  updateSaveState();
  wireEasyWay();
  drawSlimCards();
  openAtFirst();

  // v24237 — signed in with the account of the boards (js/auth.js): the
  // designs of the airport are read, and saved there as they are edited
  if (Sign) Sign.init(function () {});
  refreshCloud().then(openAsked);

  // the example flights of the pictures, and the weather of the airport
  async function reloadData() {
    try {
      flightRows = await dataAdapter.flights('departures');
      arrivalRows = await dataAdapter.flights('arrivals');
      try { weatherNow = await dataAdapter.weather(); } catch (error) { weatherNow = null; }
    } catch (error) {
      toast('The example flights could not be read.');
    }
    flightRowsLoaded = true;
    renderSet(); renderCanvas(); renderEasyPanel();
    kindPictures = null;
    if (view === 'start') { drawSlimCards(); renderStart(); }
  }
  reloadData();
})();
