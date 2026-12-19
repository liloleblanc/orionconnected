/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   FIDS v11p — Sidebar Settings JS (Push Layout)
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

// ── Load menu.html into the page ──────────────────────────────────────────
// Fetch-based loader. Init runs after the fragment is in the DOM — no timeout races.
(async function loadMenuFragment() {
  try {
    // v23800 — THE MARKUP IS BUSTED LIKE EVERYTHING ELSE.
    // menu.js carries ?v=<build tag> from the HTML; this fragment carried
    // nothing. The two are one unit — the script reads elements the fragment
    // declares — so a stale fragment against a fresh script is a console whose
    // newest controls simply are not there, with no error to explain it. That
    // is the shape of the report that led here: a field that had shipped, on a
    // page that had not.
    //
    // no-cache already asks for a revalidation, and must-revalidate is set at
    // the edge, so this is usually survivable. Usually is not a guarantee, and
    // the cost of the guarantee is nine characters.
    const _mv = (typeof FIDS_BUILD_TAG !== 'undefined') ? FIDS_BUILD_TAG : Date.now();
    const res = await fetch('menu.html?v=' + encodeURIComponent(_mv), { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const container = document.createElement('div');
    container.innerHTML = html;
    // Insert before first child so the menu trigger/sidebar wrap the board
    document.body.insertBefore(container, document.body.firstChild);
    // v24200 (review) — the words a visitor reads in it (Board, Search) from
    // the store, in the lead language of the board, as the boards fill their
    // own markup at load (BoardStrings.applyStatic); a change of the languages
    // paints them again with the rest of the page (BoardStrings.langsChanged)
    try { if (typeof BoardStrings !== 'undefined' && BoardStrings.applyStatic) BoardStrings.applyStatic(container); } catch (e) {}
    // Initialize after insertion — menu elements now exist
    _cuWireStudioLink(container);
    if (typeof _syncMenu === 'function') _syncMenu();
    // Late repaint: the airport code resolves after boot, so Customize is
    // painted again once it is known.
    setTimeout(function () {
      try { if (typeof _cuPaintForm === 'function') _cuPaintForm(_cuLoad()); } catch (e) {}
    }, 2500);
  } catch (err) {
    console.error('[menu] Failed to load menu.html:', err);
  }
})();

// v24238 — THE DISPLAY STUDIO, the one designer. The Template Designer
// (designer.html), its board side (template-renderer.js) and its screen copy
// (screen-capture.js) are retired: Customize carries one link, which opens
// the Studio for the airport this board shows. Its ?ap= is written when the
// link is pressed, so a board that changed airport since the menu loaded
// opens the right one. The Studio decides who may change a design (Admin, or
// a Manager of that airport); everyone else looks.
function cuStudioAddress() {
  var ap = '';
  try {
    ap = String((document.getElementById('apSel') || {}).value || sessionStorage.getItem('fids_airport') || localStorage.getItem('fids_airport') || '');
  } catch (e) {}
  ap = ap.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  return 'studio/' + (ap.length >= 3 ? '?ap=' + encodeURIComponent(ap) : '');
}
function _cuWireStudioLink(root) {
  var a = root && root.querySelector ? root.querySelector('#cuStudioLink') : null;
  if (!a || a._studioWired) return;
  a._studioWired = true;
  var paint = function () { a.setAttribute('href', cuStudioAddress()); };
  paint();
  // before the browser follows it (the bar's dropdown keeps its own clicks)
  a.addEventListener('pointerdown', paint);
  a.addEventListener('focus', paint);
  a.addEventListener('click', paint);
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// TAB SWITCHING
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
function smSwitchTab(tabId) {
  document.querySelectorAll('.sm-tab').forEach(function(t) {
    t.classList.toggle('active', t.getAttribute('data-tab') === tabId);
  });
  document.querySelectorAll('.sm-tab-content').forEach(function(c) {
    c.classList.toggle('active', c.id === 'smTab_' + tabId);
  });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// v24250 — DRY DOCK, SCREENS AND ONE FONT FOR MANY AIRPORTS ARE GONE FROM
// THE AIRPORT TAB. They were Admin copies of what the settings page does for
// the same people: Airport (dry dock), Screens, and Look, Font (The same font
// at other airports). The worker routes they used (/api/dry-dock,
// /api/screens, /api/bulk-font) stay, and still refuse anyone they refused:
// the settings page uses them. The Airport tab says where each one went
// (menu.html, acMoved).
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// THEME (v218.99.11)
// Light is the default — it is the mode used during the day. Dark is a toggle
// for nighttime. Auto-pick on first open based on local time (6am-7pm =
// light, else dark). Manual toggle wins and persists in localStorage.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
function _smGetSavedTheme() {
  try { return localStorage.getItem('fids_console_theme') || ''; } catch (e) { return ''; }
}
function _smTimeOfDayTheme() {
  var h = new Date().getHours();
  return (h >= 6 && h < 19) ? 'light' : 'dark';
}
function smApplyTheme(theme) {
  if (theme !== 'light' && theme !== 'dark') theme = 'light';
  var panel = document.getElementById('overlayMenu');
  if (panel) panel.setAttribute('data-theme', theme);
  // v23478 — AND EVERYTHING THE CONSOLE OPENS OUTSIDE ITSELF. The dark tokens
  // were scoped to .settings-sidebar[data-theme], but the pickers append their
  // modal to document.body, outside that element — so they never saw the theme
  // at all and sat on whatever they had hardcoded. Stamping the root as well
  // lets menu.css hand the same tokens to anything the console opens.
  try { document.documentElement.setAttribute('data-console-theme', theme); } catch (e) {}
  var icon = document.getElementById('smThemeToggleIcon');
  if (icon) icon.textContent = theme === 'dark' ? '☀' : '☾';
  var btn = document.getElementById('smThemeToggle');
  if (btn) btn.title = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
}
function smToggleTheme() {
  var panel = document.getElementById('overlayMenu');
  var current = (panel && panel.getAttribute('data-theme')) || 'light';
  var next = current === 'dark' ? 'light' : 'dark';
  smApplyTheme(next);
  try { localStorage.setItem('fids_console_theme', next); } catch (e) {}
}
function _smInitTheme() {
  var saved = _smGetSavedTheme();
  var theme = saved || _smTimeOfDayTheme();
  smApplyTheme(theme);
}

// v23484 — THE PICKER HAS TO LIVE ON THE BODY, NOT INSIDE THE PANEL.
// #mlPickerModal is position:fixed;inset:0, which
// should centre it on the viewport — except it is markup inside menu.html, which
// is injected into .ctrl, and fids.css:45 gives .ctrl.show `transform:
// translateY(0)` for its slide-in. ANY transform other than `none` makes that
// element the containing block for fixed-position descendants, so inset:0
// resolved against the panel's box instead of the screen and the dialog hung off
// the top edge with its first rows unreachable.
// Re-parenting to <body> on open is immune to that, and to any future ancestor
// that picks up a transform/filter/will-change. Cheap: the node moves once.
function _fidsDetachModal(modal) {
  try { if (modal && modal.parentElement !== document.body) document.body.appendChild(modal); } catch (e) {}
  // v24223 — a click inside it must not shut the menu bar dropdown it came from
  try { if (modal) modal.setAttribute('data-mbar-keep', ''); } catch (e) {}
  return modal;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// OPEN / CLOSE — push layout
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
function openOverlayMenu() {
  var m = document.getElementById('overlayMenu');
  if (!m) return;
  if (!_acGetToken()) return;   // v24200 — the console is for signed-in staff only
  _smInitTheme();
  m.classList.add('open');
  document.body.classList.add('sidebar-open');
  _syncMenu();
}

function closeOverlayMenu() {
  var m = document.getElementById('overlayMenu');
  if (!m) return;
  m.classList.remove('open');
  document.body.classList.remove('sidebar-open');
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// SYNC MENU STATE WITH BOARD
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// v24200 (review) — the console label of the screen type, a staff word:
// painted here, for _syncMenu and for changeScreenType (fids-core.js) when the
// type changes. v24250 — the display-type pills of Board are gone (Display in
// the bar switches the screen type, for everyone), so there are none to light.
function _menuSyncDisplay(val) {
  // The air traffic screen (traffic.html) is offered only at an airport that
  // has one (window.FIDS_TRAFFIC_AIRPORTS, fids-core.js): its button on the
  // visitor bar (menubar.js).
  var tAp = String((document.getElementById('apSel') || {}).value || '').toUpperCase();
  var tHas = !!(window.FIDS_TRAFFIC_AIRPORTS || {})[tAp];
  var tBtn = document.getElementById('mbarTraffic');
  if (tBtn) tBtn.style.display = tHas ? '' : 'none';
  var dLabel = document.getElementById('menuDisplayLabel');
  if (dLabel) {
    if (val === 'traffic') {
      var tWord = '';
      try { tWord = BoardStrings.bs('trafficTitle', BoardStrings.bootLangs()[0] || 'en'); } catch (e) {}
      dLabel.textContent = String(tWord || '').toUpperCase();
    } else {
      dLabel.textContent = ({ main: 'FIDS', gate: 'GIDS', baggage: 'BIDS' })[val] || 'FIDS';
    }
  }
}

function _syncMenu() {
  // The console label of the screen type, and Air traffic in the bar
  _menuSyncDisplay(typeof screenType !== 'undefined' ? screenType : 'main');

  // v24250 — the second gate list of Board (Gate / Carousel) is gone: the
  // gate or belt box of Display (subScreenSel) is the one, for everyone.

  // View mode
  ['dep','arr','rotate'].forEach(function(m) {
    var btn = document.getElementById('menuMode_' + m);
    if (btn) btn.classList.toggle('active', (typeof viewMode !== 'undefined' ? viewMode : 'rotate') === m);
  });

  // Screen setup — orientation pills + the three filter selects
  try { _menuFillScreenFilters(); } catch (e) {}

  // Languages
  if (typeof langs !== 'undefined') {
    ['en','fr','es','de','it','pt','ja','zh','ar'].forEach(function(l) {
      var btn = document.getElementById('menuLang_' + l);
      if (btn) btn.classList.toggle('active', langs.indexOf(l) !== -1);
    });
  }

  // Airport label
  var apLabel = document.getElementById('menuApLabel');
  var apSel = document.getElementById('apSel');
  if (apLabel && apSel) apLabel.textContent = apSel.value;

  // v24236 — the LIVE / DEMO word of the console, its dot and its header
  // badge are gone (menu.html): nothing to paint.

  // Background mode pills
  var bgMode = (typeof GATE_BG_MODE !== 'undefined') ? GATE_BG_MODE : (typeof gateBgMode !== 'undefined' ? gateBgMode : 'photo');
  ['light','dark','sky','photo','airline','custom','sunset','storm','space','aurora'].forEach(function(m) {
    var btn = document.getElementById('smBg_' + m);
    if (btn) btn.classList.toggle('active', bgMode === m);
  });
  // v24246 — switched off where the line of this TV in the Screens list decides
  try { _cuTvChoiceLocks(); } catch (e) {}
}

// v24246 — A TV IN THE SCREENS LIST WITH ITS OWN BACKGROUND OR BAG ROW SIZE.
// Its line there decides them (fids-core.js _fidsTvBg and _fidsTvBagSize), as
// it decides its languages, its turn and its gate blocks (v24231), so the
// controls for them here are switched off on that TV and say where they are
// set. The gate blocks and their order say so in their own panel
// (cuRenderGidsBlocks). A TV with none keeps every control as before.
var _CU_TV_SET = 'Set for this TV on the settings page.';
function _cuTvLock(id, locked) {
  var b = document.getElementById(id);
  if (!b) return;
  b.disabled = !!locked;
  b.style.opacity = locked ? '0.4' : '';
  b.style.cursor = locked ? 'not-allowed' : '';
  if (locked) b.setAttribute('title', _CU_TV_SET);
  else if (b.getAttribute('title') === _CU_TV_SET) b.removeAttribute('title');
}
function _cuTvChoiceLocks() {
  var bg = false, size = false;
  try { bg = typeof _fidsTvBg === 'function' && !!_fidsTvBg(); } catch (e) {}
  try { size = typeof _fidsTvBagSize === 'function' && !!_fidsTvBagSize(); } catch (e) {}
  ['smBg_photo', 'smBg_airline', 'smBg_custom', 'smBgManage'].forEach(function (id) { _cuTvLock(id, bg); });
  ['cuSizeSmall', 'cuSizeMedium', 'cuSizeLarge'].forEach(function (id) { _cuTvLock(id, size); });
  var bn = document.getElementById('smBgTv');
  if (bn) bn.style.display = bg ? '' : 'none';
  var sn = document.getElementById('cuSizeTv');
  if (sn) sn.style.display = size ? '' : 'none';
  var note = document.getElementById('cuSizeNote');
  if (note) note.style.display = size ? 'none' : '';
  return { bg: bg, size: size };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MENU ACTIONS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// v24145 — ONE LINK HELPER. Every board link the menu builds goes through
// fidsBoardUrl (host-airport.js): the airport address on .com and .ca, the
// old relative page.html?ap= link where a page cannot leave its origin (a
// preview, a frame, an admin signed in here). The fallback is that old link,
// for a page that somehow lacks host-airport.js.
function _menuBoardUrl(code, page, params) {
  try { if (typeof window.fidsBoardUrl === 'function') return window.fidsBoardUrl(code, page, params); } catch (e) {}
  var q = 'ap=' + encodeURIComponent(code);
  for (var k in (params || {})) if (Object.prototype.hasOwnProperty.call(params, k) && params[k]) q += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
  return page + '.html?' + q;
}

// v24145 — the airport this page shows when the address carries no ?ap=:
// the airport address it is on (host-airport.js), else this tab, else YQM.
function _menuHostAirport() {
  try { if (window.__ocFromHost) return String(window.__ocFromHost).toUpperCase(); } catch (e) {}
  try { var s = sessionStorage.getItem('fids_airport'); if (s) return String(s).toUpperCase(); } catch (e) {}
  return '';
}

function menuChangeDisplay(type) {
  var currentPage = window.location.pathname.split('/').pop().replace('.html','');
  var targetMap = { main: 'fids', gate: 'gids', baggage: 'bids', traffic: 'traffic' };
  var target = targetMap[type] || 'fids';

  // the air traffic screen is a page of its own, with no screen type to switch to here
  if (currentPage === 'traffic' && target === 'traffic') {
    closeOverlayMenu();
    return;
  }
  if (currentPage === target) {
    var sel = document.getElementById('screenTypeSel');
    if (sel) sel.value = type;
    if (typeof changeScreenType === 'function') changeScreenType(type);
    setTimeout(_syncMenu, 300);
    return;
  }

  var ap = (document.getElementById('apSel') || {}).value || 'YQM';
  var mode = (typeof LIVE_MODE !== 'undefined' && LIVE_MODE) ? 'live' : 'demo';
  closeOverlayMenu();
  setTimeout(function() {
    window.location.href = _menuBoardUrl(ap, target, { mode: mode });
  }, 200);
}

function menuSetViewMode(m) {
  if (typeof setViewMode === 'function') setViewMode(m);
  _syncMenu();
}

// ━━━ SCREEN SETUP — orientation + per-monitor filters ━━━━━━━━━━━━━━━━━━
// Same three filters the URL takes,
// driven by clicks instead. Every control writes the URL back into the
// address bar, so the menu and the URL are never two ways of saying
// different things — and 'Copy Screen URL' hands over exactly what to paste
// into the next kiosk.

function _menuScreenUrl() {
  var u = new URL(window.location.href);
  function set(k, v) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); }
  try {
    // v24145 — on its own airport address a board needs no ?ap=: it is not
    // added there, though one the address already carries is kept in step
    // (a registered screen compares it with its assignment).
    var _apV = (document.getElementById('apSel') || {}).value || '';
    if (u.searchParams.has('ap') || String(_apV).toUpperCase() !== String(window.__ocFromHost || '').toUpperCase()) set('ap', _apV);
    set('terminal', typeof filterTerminal !== 'undefined' ? filterTerminal : '');
    set('airline',  typeof filterAirline  !== 'undefined' ? filterAirline  : '');
    set('region',   typeof filterRegion   !== 'undefined' ? filterRegion   : '');
    // the aliases the docs also accept — one spelling in the bar, not two
    u.searchParams.delete('term');
    u.searchParams.delete('al');
  } catch (e) {}
  return u;
}

function _menuSyncUrl() {
  try { history.replaceState(null, '', _menuScreenUrl().toString()); } catch (e) {}
}

// v24231 — how this TV is turned when its address does not say: its own
// choice on its line in the Screens list (fidsScreenChoices), else ''.
function _menuListedTurn() {
  try { return (window.fidsScreenChoices && window.fidsScreenChoices.turned()) || ''; } catch (e) { return ''; }
}

// Orientation is the one control that cannot apply live: ?rot= is read by an
// inline script in the document HEAD, before layout, because it swaps the
// reported innerWidth/innerHeight. Changing it means reloading.
function menuSetOrientation(rot) {
  var u = _menuScreenUrl();
  var listed = '';
  try { listed = (window.fidsScreenChoices && window.fidsScreenChoices.stored().turned) || ''; } catch (e) {}
  u.searchParams.delete('rot');
  u.searchParams.delete('orient');
  if (rot === '90' || rot === '270') u.searchParams.set('rot', rot);
  // v24231 — Auto on a TV turned on its line in the Screens list: the address
  // says so (rot=0), as the address wins over the list on its page
  else if (rot !== 'up' && listed) u.searchParams.set('rot', '0');
  // 'Force Upright' is the escape hatch for a screen that IS portrait but
  // whose viewport did not read as one when the page loaded — a rotator
  // iframe, a window opened landscape and moved, a kiosk shell that reports
  // its pre-rotation size. Auto-detection cannot see any of those; an
  // explicit flag can.
  else if (rot === 'up') u.searchParams.set('orient', 'portrait');
  if (typeof closeOverlayMenu === 'function') closeOverlayMenu();
  setTimeout(function () { window.location.href = u.toString(); }, 200);
}

function menuSetScreenFilter(kind, val) {
  val = (val || '').trim();
  try {
    if (kind === 'terminal') filterTerminal = val;
    else if (kind === 'airline') filterAirline = val.toUpperCase();
    else if (kind === 'region') filterRegion = val;
  } catch (e) { return; }
  _menuSyncUrl();
  try { if (typeof currentPage !== 'undefined') currentPage = 0; } catch (e) {}
  try { if (typeof updateFilterCount === 'function') updateFilterCount(); } catch (e) {}
  try { if (typeof render === 'function') render(); } catch (e) {}
  _syncMenu();
}

function menuClearScreenFilters() {
  try { filterTerminal = ''; filterAirline = ''; filterRegion = ''; } catch (e) {}
  _menuSyncUrl();
  try { if (typeof updateFilterCount === 'function') updateFilterCount(); } catch (e) {}
  try { if (typeof render === 'function') render(); } catch (e) {}
  _syncMenu();
}

// v24231 — THE COPIED ADDRESS MAKES THE NEXT KIOSK THE SAME AS THIS ONE.
// The address of the page carries the airport, the filters and a turned
// screen; the languages, departures or arrivals and the gate or belt on
// screen stayed in this browser, so the kiosk set up from a copy did not
// match. They are written out here, in the copy only (written into the
// address of this page they would hold it to them). The code of a TV in the
// Screens list is left out: a second TV with that code would follow the line
// of the first, and a copy is for a kiosk that is not in the list. What the
// list chose for this TV comes along as words in the address.
function _menuCopyAddress() {
  var u = _menuScreenUrl();
  function set(k, v) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); }
  try {
    if (/^[A-HJ-NP-Z2-9]{6}$/.test(u.searchParams.get('screen') || '')) u.searchParams.delete('screen');
    // the languages, in their order (the first is the main one), when they
    // were chosen: by the address, on its line in the Screens list, or
    // picked in this browser (fids_langs_<IATA>). On the languages of the
    // airport the copy leaves them out, so a kiosk set up from it follows
    // the airport when its languages change.
    var chosenL = !!(u.searchParams.get('langs') || u.searchParams.get('lang'));
    if (!chosenL) { try { chosenL = !!(window.fidsScreenChoices && window.fidsScreenChoices.langs()); } catch (eL) {} }
    if (!chosenL) {
      try {
        var apL = String((document.getElementById('apSel') || {}).value || '').toUpperCase();
        chosenL = !!(apL && window.localStorage.getItem('fids_langs_' + apL));
      } catch (eS) {}
    }
    if (chosenL && typeof langs !== 'undefined' && Array.isArray(langs) && langs.length) {
      set('langs', langs.join(','));
      u.searchParams.delete('lang');                       // one spelling in the copy
    }
    var page = (document.body && document.body.getAttribute('data-page')) || 'fids';
    if (page === 'fids') {
      var vm = (typeof viewMode !== 'undefined') ? viewMode : '';
      var m = u.searchParams.get('mode') || '';
      if (vm === 'dep' || vm === 'arr') u.searchParams.set('mode', vm);
      else if (m === 'dep' || m === 'arr') u.searchParams.delete('mode');
    }
    var st = (typeof screenType !== 'undefined') ? screenType : '';
    var sub = (typeof subScreenVal !== 'undefined') ? String(subScreenVal || '') : '';
    if (page === 'gids' && st === 'gate' && sub) set('gate', sub);
    if (page === 'bids' && st === 'baggage' && sub && (typeof BIDS_UNASSIGNED === 'undefined' || sub !== BIDS_UNASSIGNED)) {
      set('belt', sub);
      u.searchParams.delete('carousel');
    }
    // a turned screen the address does not say: from its line in the list
    if (!u.searchParams.get('rot') && !u.searchParams.get('orient')) {
      var t = _menuListedTurn();
      if (t === '90' || t === '270') u.searchParams.set('rot', t);
      else if (t === 'up') u.searchParams.set('orient', 'portrait');
    }
  } catch (e) {}
  return u;
}

function menuCopyScreenUrl() {
  var url = _menuCopyAddress().toString();
  // v24145 — what goes into the next kiosk is the airport address of this
  // screen, not the address this page happens to be on (an admin signed in
  // on fids.<zone> stays there; the screen it sets up does not).
  try {
    if (typeof window.fidsAirportAddress === 'function') {
      var _cu = new URL(url);
      var _ca = window.fidsAirportAddress({ hostname: _cu.hostname, pathname: _cu.pathname, search: _cu.search, hash: _cu.hash },
        { fallback: (document.getElementById('apSel') || {}).value || _menuHostAirport() }, window.fidsHostAirport, window.fidsRealIata);
      if (_ca) url = _ca;
    }
  } catch (e) {}
  var btn = document.getElementById('menuCopyUrlBtn');
  function done(ok) {
    if (!btn) return;
    var old = btn.textContent;
    btn.textContent = ok ? 'Copied ✓' : url;
    setTimeout(function () { btn.textContent = old; }, ok ? 1600 : 6000);
  }
  // Kiosks are often served over plain http or run an old browser, where
  // navigator.clipboard is simply absent — fall back to the textarea trick,
  // and if even that fails show the URL so it can be read off the screen.
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
      return;
    }
  } catch (e) {}
  try {
    var ta = document.createElement('textarea');
    ta.value = url; ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    var ok = document.execCommand('copy');
    document.body.removeChild(ta);
    done(ok);
  } catch (e) { done(false); }
}

// Options come from the flights actually on the board right now, so a
// terminal or carrier that this airport does not have never appears.
//
// Built with createElement + textContent, never innerHTML: the current
// values reach this function from the QUERY STRING, so string-concatenating
// them into markup is an injection through a URL somebody could hand an
// operator. CodeQL flagged exactly that on the first cut of this function
// (three high-severity 'DOM text reinterpreted as HTML' alerts). The
// airline names are feed-derived too, which is no safer.
function _menuOption(value, label) {
  var o = document.createElement('option');
  o.value = value;
  o.textContent = label;
  return o;
}
// v24200 (review) — the first entry of a Show only list, or one terminal
function _menuFilterWord(kind, value) {
  try { if (typeof fidsBarFilterWord === 'function') return fidsBarFilterWord(kind, value); } catch (e) {}
  return value ? String(value) : '—';
}
function _menuFillScreenFilters() {
  var terms = [], airs = {};
  try {
    var all = (data.dep || []).concat(data.arr || []);
    var tSeen = {};
    all.forEach(function (f) {
      var t = (f.terminal || '').toString().trim().toUpperCase().replace(/^T/, '');
      if (t && t !== '—' && !tSeen[t]) { tSeen[t] = 1; terms.push(t); }
      var a = (f.airline || '').toString().trim().toUpperCase();
      if (a) airs[a] = (typeof AIRLINE_NAME !== 'undefined' && AIRLINE_NAME[a]) || a;
    });
  } catch (e) {}
  terms.sort();

  var tSel = document.getElementById('menuFilterTerminal');
  if (tSel) {
    var tCur = (typeof filterTerminal !== 'undefined' ? filterTerminal : '')
      .toString().toUpperCase().replace(/^T/, '');
    tSel.textContent = '';
    // v24200 (review) — a visitor reads these: store words in the lead
    // language of the board (fidsBarFilterWord in fids-core.js)
    if (typeof _menuBarLangOn === 'function') _menuBarLangOn(tSel);
    tSel.appendChild(_menuOption('', _menuFilterWord('terminal', '')));
    terms.forEach(function (t) { tSel.appendChild(_menuOption(t, _menuFilterWord('terminal', t))); });
    // A terminal filter set from a URL for an airport whose board has no
    // terminal column would vanish from the list and silently reset — keep it.
    if (tCur && terms.indexOf(tCur) === -1) tSel.appendChild(_menuOption(tCur, _menuFilterWord('terminal', tCur)));
    tSel.value = tCur;
    tSel.parentElement.style.display = (terms.length || tCur) ? '' : 'none';
  }

  var aSel = document.getElementById('menuFilterAirline');
  if (aSel) {
    var aCur = (typeof filterAirline !== 'undefined' ? filterAirline : '').toString().toUpperCase();
    var codes = Object.keys(airs).sort(function (x, y) { return airs[x].localeCompare(airs[y]); });
    aSel.textContent = '';
    var _anyAir = _menuOption('', _menuFilterWord('airline'));
    if (typeof _menuBarLangOn === 'function') _menuBarLangOn(_anyAir);
    aSel.appendChild(_anyAir);
    codes.forEach(function (c) { aSel.appendChild(_menuOption(c, airs[c])); });
    if (aCur && codes.indexOf(aCur) === -1) aSel.appendChild(_menuOption(aCur, aCur));
    aSel.value = aCur;
  }

  var rSel = document.getElementById('menuFilterRegion');
  if (rSel) {
    var rCur = (typeof filterRegion !== 'undefined' ? filterRegion : '').toString().toLowerCase();
    if (rCur && !Array.prototype.some.call(rSel.options, function (o) { return o.value === rCur; })) {
      rSel.appendChild(_menuOption(rCur, rCur));
    }
    rSel.value = rCur;
  }

  var rot = '0';
  try {
    var qp = new URLSearchParams(window.location.search);
    // v24231 — else as the Screens list turned this TV (Auto when neither)
    rot = qp.get('rot') || (qp.get('orient') === 'portrait' ? 'up' : '') || _menuListedTurn() || '0';
  } catch (e) {}
  ['0', 'up', '90', '270'].forEach(function (r) {
    var b = document.getElementById('menuRot_' + r);
    if (b) b.classList.toggle('active', rot === r);
  });
}


function menuToggleLang(l) {
  if (typeof toggleLang === 'function') toggleLang(l);
  _syncMenu();
}

function menuSetBg(mode) {
  if (typeof setDedicatedBgMode === 'function') {
    setDedicatedBgMode(mode);
  } else {
    try {
      if (typeof setGateBgMode === 'function') setGateBgMode(mode);
      if (typeof dedicatedRenderKey !== 'undefined') dedicatedRenderKey = '';
      if (typeof renderDedicatedScreen === 'function') renderDedicatedScreen();
      else if (typeof render === 'function') render();
    } catch (e) { console.error('[menu] menuSetBg failed:', e); }
  }
  _syncMenu();
}

function menuGoToPicker() {
  closeOverlayMenu();
  window.location.href = 'picker.html';
}

// v24200 — LOGOUT ENDS THE SESSION, IN BOTH STORES, AND THIS SCREEN STAYS UP.
// It cleared sessionStorage only, while the token reader looks at the durable
// localStorage copy first, so the next load was signed in again for up to
// 24 hours. fidsSignOut (fids-core.js) clears the four keys clearToken in
// auth.js clears; the page then reloads as itself, signed out, without the
// login or live words in its address that would open the login dialog again.
function menuLogout() {
  try { closeOverlayMenu(); } catch (e) {}
  if (typeof fidsSignOut === 'function') {
    fidsSignOut();
  } else {
    try { localStorage.removeItem('fids_token'); localStorage.removeItem('fids_user'); } catch (e) {}
    try { sessionStorage.removeItem('fids_token'); sessionStorage.removeItem('fids_user'); } catch (e) {}
  }
  try { sessionStorage.removeItem('fids_mode'); } catch (e) {}
  _menuReloadSignedOut();
}
function _menuReloadSignedOut() {
  var here = String(window.location.href);
  var next = here;
  try {
    var u = new URL(here);
    u.searchParams.delete('login');
    u.searchParams.delete('live');
    if (u.hash === '#login' || u.hash === '#live') u.hash = '';
    next = u.toString();
  } catch (e) {}
  if (next === here) { window.location.reload(); return; }
  // One navigation, and nothing after it. The new address has no fragment,
  // so replace() loads the page again even when only #login or #live was
  // taken off (only an address that keeps a fragment moves within the page).
  // A reload() called after it went to the old address, #login still on it,
  // and cancelled the replace: the screen came back signed out with the
  // login dialog open.
  window.location.replace(next);
}

// v24255 — THE COLOUR PRESETS AND THE FONT OF ONE BROWSER ARE GONE. The old
// preset grid had left menu.html long ago, and its last pick (or an old font
// pick) was still put back on the board 300 ms after every signed-in load,
// with nothing left to undo it. The theme, the colours, the colour sets and
// the font of an airport are set on the settings page (Look). What this
// browser saved before stays where it is: fids_active_preset and fids_font
// are read by nothing, and Customize offers the colour sets this browser
// still holds to the airport (_cuKeptSets).

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// ESC KEY
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// v24232 — a press the board already used to close something on top
// (_fidsEscape in fids-core.js marks it defaultPrevented) is not used here
// again: one press of Esc closes one layer.
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    var m = document.getElementById('overlayMenu');
    if (m && m.classList.contains('open')) {
      closeOverlayMenu();
      e.stopPropagation();
      e.preventDefault();
    }
  }
});

// v24236 — the old airline logo size of this browser (menuSetLogoSize, and
// its replay of fids_logo_size at load) is gone: no control set it any more,
// and the sizes of the logos are the row size and the airport logo size of
// the airport (#1255). A saved fids_logo_size is left where it is, unread.

// v24250 — THE AIRPORT LOGO OF ONE BROWSER IS GONE (menuSetAirportLogo, its
// restore at load, and the small logo it put beside the airport name). It was
// kept in this browser only (fids_airport_logo_IATA), showed twice after a
// reload, and fought the logo of the airport: a TV holding one kept showing
// it after the logo was taken off on the settings page. No board reads that
// key now (fids-core.js); the airport logo is the one of the airport record,
// set on the settings page (Airport, Airport logo).

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   PHASE 3 — AIRPORT ADMIN PANEL (admin-only)
   Wire up the "Airport" tab inserted in menu.html.
   Saves airport config + airline logo overrides via the new Worker endpoints.
   Uses _acFetch() for admin-gated requests.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

// v24200 — THE ADMIN TABS FOLLOW THE SESSION TOKEN, ALL THE TIME.
// Airport, Media and Users showed from browser state anyone can type
// (sessionStorage fids_user.role, Auth.isAdmin, or a token payload read with
// no expiry check), and were checked for eight seconds after load, then never
// again. They follow fidsSignedInRole now (fids-core.js): the role named by a
// valid, unexpired session token, checked whenever the session changes and
// every two seconds. The worker still refuses every write but an admin one.
function _menuIsAdmin() {
  try { return typeof fidsSignedInRole === 'function' && fidsSignedInRole() === 'admin'; } catch (e) { return false; }
}
// v24227 — the look of an airport is saved by an Admin, or by a Manager of
// that airport (the airports of their account, fidsCanChangeAirport in
// fids-core.js). The worker decides each save from the account itself.
function _menuMayPublish(code) {
  try {
    if (_menuIsAdmin()) return true;
    return typeof fidsSignedInRole === 'function' && fidsSignedInRole() === 'operator' &&
      typeof fidsCanChangeAirport === 'function' && fidsCanChangeAirport(code);
  } catch (e) { return false; }
}
function _menuSyncAdminTabs() {
  var admin = _menuIsAdmin();
  // v24250 — the Users tab is a link to People on the settings page (smUsersMoved)
  ['smTabAirport', 'smTabMedia', 'smUsersMoved', 'smSectionAdmin'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.style.display = admin ? '' : 'none';
  });
  // An admin tab left open when the session ends goes back to Customize
  // (v24236: the first tab of the console; it has no Display tab any more).
  if (!admin) {
    var open = document.querySelector('.sm-tab-content.active');
    if (open && /^smTab_(airport|media)$/.test(open.id || '') && typeof window.smSwitchTab === 'function') window.smSwitchTab('customize');
  }
  return admin;
}

(function setupAirportAdminTab() {
  try { _menuSyncAdminTabs(); } catch (e) {}
  try { window.addEventListener('fids-signed-in-change', function () { try { _menuSyncAdminTabs(); } catch (e) {} }); } catch (e) {}
  setInterval(function () { try { _menuSyncAdminTabs(); } catch (e) {} }, 2000);

  // Hook into smSwitchTab so we refresh the panel state when user opens it.
  // We wrap the existing smSwitchTab without breaking it for the other tabs.
  var _originalSwitch = window.smSwitchTab;
  window.smSwitchTab = function(tabId) {
    if (typeof _originalSwitch === 'function') _originalSwitch(tabId);
    if (tabId === 'airport') {
      try { acRefreshPanel(); } catch (e) { console.error('[airport admin]', e); }
    }
  };
})();

// v24250 — THE USERS TAB IS GONE. Its list, Add User and Delete were an Admin
// copy of People on the settings page, which also changes a role, the
// airports of a Manager and a password. The worker routes (/auth/users) stay,
// Admin only, as before. The nav rail and the bar link to People
// (smUsersMoved, menubar.js).

// ── Helper: get the airport code currently selected on the board ─────
function _acCurrentCode() {
  try {
    var sel = document.getElementById('apSel');
    if (sel && sel.value) return String(sel.value).toUpperCase();
  } catch(e) {}
  try {
    if (window._gateIata) return String(window._gateIata).toUpperCase();
  } catch(e) {}
  return 'YQM';
}

// ── Worker base URL — works without Auth module ──────────────────────
var _AC_WORKER_URL = 'https://fids-proxy.n-leblanc1984.workers.dev';

// ── Token getter ─────────────────────────────────────────────────────
// v24200 — the one session helper (fidsSession in fids-core.js): the token of
// a valid, unexpired session, or null. An expired or unreadable token is not
// handed out, so every signed-in check of the menu (the cloud save, the
// floor control, the console) agrees with what the boards show.
function _acGetToken() {
  try {
    if (typeof fidsSession === 'function') { var s = fidsSession(); return s ? s.token : null; }
  } catch (e) {}
  return null;
}

// ── authFetch wrapper — works whether or not Auth module is loaded ───
// v22839 — 401 RESCUE
// The token lives 24h; when it dies, every save
// on the device fails with a bare HTTP 401 and no way back short of
// knowing to re-login. A 401 now clears the stale token and pops the
// login modal on the spot — the form keeps its values, so it's sign in
// and hit Save again. Not airport-specific: YHU was just what was
// being edited when the token aged out.
async function _acFetch(url, opts) {
  opts = opts || {};
  opts.headers = opts.headers || {};
  var token = _acGetToken();
  if (token) opts.headers['Authorization'] = 'Bearer ' + token;
  var res = await fetch(url, opts);
  // v23170 — ONLY AN ACTUALLY-DEAD TOKEN ENDS THE SESSION.
  //
  // This used to treat EVERY 401 as "your login expired" and wipe the session
  // on the spot. But a 401 also comes back for reasons that have nothing to do
  // with the token — an endpoint that wants a different credential, a
  // permission the account genuinely lacks, a transient upstream failure — and
  // each of those logged the operator out mid-edit for no reason. That is a
  // large part of the reported symptom: an admin session dropping to demo
  // with no warning.
  //
  // So decide it from the token itself, which is knowable locally: if it has
  // expired, the session really is over — clear it and prompt. If it has NOT,
  // the 401 was about this particular request, so report that and leave the
  // session alone.
  if (res && res.status === 401) {
    var _expired = true;                     // no readable token => treat as dead
    try {
      var _t = _acGetToken();
      if (_t) {
        var _p = JSON.parse(atob(_t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        _expired = !!(_p && _p.exp && (Date.now() / 1000) > _p.exp);
      }
    } catch (e) { _expired = true; }
    // v24200 — THE WORKER SAYING THE TOKEN ITSELF IS NO GOOD ENDS IT TOO.
    // The worker answers 'Invalid or expired token' only when the signature
    // or the expiry of the token fails (fids-proxy.js, the /api gate): a new
    // signing secret, or a clock on this screen that runs behind. The token
    // looks good here and will never work again, and the board kept showing
    // the menu while every write failed, saying the login was still active.
    // Any other 401 (no header, another credential, a refusal of this one
    // request) still leaves the session alone, as v23170 decided.
    if (!_expired && token) {
      try {
        var _body = await res.clone().json();
        if (_body && _body.error === 'Invalid or expired token') _expired = true;
      } catch (e) {}
    }

    if (_expired) {
      // v24200 — through fidsSignOut when the board has it: both stores, and
      // the other tabs holding the same session end it too.
      if (typeof fidsSignOut === 'function') {
        try { fidsSignOut(); } catch (e) {}
      } else {
        try { localStorage.removeItem('fids_token'); localStorage.removeItem('fids_user'); } catch (e) {}
        try { sessionStorage.removeItem('fids_token'); sessionStorage.removeItem('fids_user'); } catch (e) {}
        try { if (typeof Auth !== 'undefined' && Auth.logout) Auth.logout(); } catch (e) {}
      }
      try { if (typeof showLoginModal === 'function') showLoginModal(); } catch (e) {}
      try {
        _acFlash('Your login expired — sign in, then hit Save again / Session expirée — reconnectez-vous puis sauvegardez', true);
      } catch (e) {}
    } else {
      // Session is fine — this request was refused on its own merits.
      try {
        _acFlash('That action was refused (401) — your login is still active / Action refusée (401) — votre session est toujours active', true);
      } catch (e) {}
    }
  }
  return res;
}

// ── Show/hide a small flash message in the admin panel ────────────────
function _acFlash(msg, isError) {
  var el = document.getElementById('acFlash');
  if (!el) return;
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
  el.style.background = isError ? '#7f1d1d' : '#064e3b';
  el.style.color = '#fff';
  if (msg) {
    setTimeout(function() {
      if (el.textContent === msg) { el.style.display = 'none'; el.textContent = ''; }
    }, 4000);
  }
}

// ── Refresh the Airport tab for the current airport ──────────────────
// v24250 — the header and the airline logo overrides: Display Name, Airport
// Logo (Pick from Library, Remove), the logo position and Save airport config
// are gone (the settings page, Airport). The airport record is read for the
// header only, from the public route.
async function acRefreshPanel() {
  var code = _acCurrentCode();
  var codeEl = document.getElementById('acAirportCode');
  if (codeEl) codeEl.textContent = code;
  var statusEl = document.getElementById('acAirportStatus');
  try {
    var res = await fetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code), { cache: 'no-cache' });
    if (res.status === 404) {
      if (statusEl) { statusEl.textContent = 'no config'; statusEl.style.background = '#374151'; statusEl.style.color = '#9ca3af'; }
    } else if (res.ok) {
      if (statusEl) { statusEl.textContent = 'configured'; statusEl.style.background = '#065f46'; statusEl.style.color = '#d1fae5'; }
    }
  } catch (e) {
    if (statusEl) { statusEl.textContent = 'load failed'; statusEl.style.background = '#7f1d1d'; statusEl.style.color = '#fecaca'; }
  }
  // Refresh airline overrides
  await acLoadOverrideList();
}

// v24226 — Delete config is gone: one click wiped the airport's whole look
// (theme, colours, font, row size, weather, gate blocks, ticker, logo and its
// file) while its warning spoke of the name, logo and position only. The
// worker refuses the request as well (fids-proxy.js).

// ── Airline overrides ─────────────────────────────────────────────────
async function acLoadOverrideList() {
  var code = _acCurrentCode();
  var listEl = document.getElementById('acOverrideList');
  if (!listEl) return;
  listEl.innerHTML = '<div style="font-size:11px;color:#9ca3af;">Loading…</div>';
  try {
    var res = await fetch(_AC_WORKER_URL + '/api/airline-override/' + encodeURIComponent(code), { cache: 'no-cache' });
    var body = res.ok ? await res.json() : { overrides: {} };
    var overrides = body.overrides || {};
    var keys = Object.keys(overrides).sort();
    if (!keys.length) {
      listEl.innerHTML = '<div style="font-size:11px;color:#9ca3af;font-style:italic;">No airline overrides set for ' + code + '.</div>';
      return;
    }
    var html = '';
    keys.forEach(function(al) {
      var ov = overrides[al] || {};
      html += '<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid #374151;border-radius:4px;margin-bottom:4px;background:#1f2937;">'
            + '<img src="' + (ov.url || '') + '" alt="" style="width:36px;height:36px;object-fit:contain;background:#fff;border-radius:3px;">'
            + '<span style="font-weight:600;color:#fff;letter-spacing:1px;width:48px;">' + al + '</span>'
            + '<span style="flex:1;font-size:11px;color:#9ca3af;text-overflow:ellipsis;overflow:hidden;white-space:nowrap;">' + (ov.url || '—') + '</span>'
            + '<button class="sm-btn sm-btn-danger sm-btn-sm" onclick="acDeleteAirlineOverride(\'' + al + '\')">Remove</button>'
            + '</div>';
    });
    listEl.innerHTML = html;
  } catch (e) {
    listEl.innerHTML = '<div style="font-size:11px;color:#fecaca;">Load failed: ' + e.message + '</div>';
  }
}

// v218.99.14 — Pick airline override logo from Media Library (replaces the
// old direct-upload flow). Uses the library's airline-logo category.
function acPickAirlineOverrideFromLibrary() {
  var alInput = document.getElementById('acAirlineCode');
  var al = (alInput.value || '').toUpperCase().trim();
  if (!al || al.length < 2 || al.length > 3) {
    _acFlash('Enter a 2-3 letter airline IATA code first.', true);
    if (alInput) alInput.focus();
    return;
  }
  if (!window.FIDS_MEDIA_PICKER) return;
  window.FIDS_MEDIA_PICKER.open({
    category: 'airline-logo',
    type: 'image',
    title: 'Pick override logo for ' + al,
    allowUpload: true,
    onPick: async function(item) {
      var code = _acCurrentCode();
      _acFlash('Saving override for ' + al + '…', false);
      try {
        var res = await _acFetch(_AC_WORKER_URL + '/api/airline-override/' + encodeURIComponent(code) + '/' + encodeURIComponent(al), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: item.url, library_id: item.id })
        });
        if (!res.ok) {
          var err = await res.json().catch(function() { return {}; });
          throw new Error(err.error || ('HTTP ' + res.status));
        }
        _acFlash('Override saved.', false);
        alInput.value = '';
        try { delete window.FIDS_AIRPORT._airlineCache[code]; window.FIDS_AIRPORT.loadAirlineOverrides(code); } catch (e) {}
        await acLoadOverrideList();
      } catch (e) {
        _acFlash('Save failed: ' + e.message, true);
      }
    }
  });
}

// Legacy direct-upload handler — kept as a fallback but the UI no longer
// triggers it. Will be removed once Phase 2 is verified.
async function acHandleAirlineLogoFile(file) {
  if (!file) return;
  var alInput = document.getElementById('acAirlineCode');
  var al = (alInput.value || '').toUpperCase().trim();
  if (!al || al.length < 2 || al.length > 3) { _acFlash('Enter a 2-3 letter airline IATA code first.', true); return; }
  if (file.size > 5 * 1024 * 1024) { _acFlash('Logo too large (max 5 MB).', true); return; }
  var code = _acCurrentCode();
  _acFlash('Uploading override for ' + al + '…', false);
  try {
    var res = await _acFetch(_AC_WORKER_URL + '/api/airline-override/' + encodeURIComponent(code) + '/' + encodeURIComponent(al) + '/logo', {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file
    });
    if (!res.ok) {
      var err = await res.json().catch(function() { return {}; });
      throw new Error(err.error || ('HTTP ' + res.status));
    }
    _acFlash('Override saved.', false);
    alInput.value = '';
    try { delete window.FIDS_AIRPORT._airlineCache[code]; window.FIDS_AIRPORT.loadAirlineOverrides(code); } catch (e) {}
    await acLoadOverrideList();
  } catch (e) {
    _acFlash('Upload failed: ' + e.message, true);
  }
}

async function acDeleteAirlineOverride(airlineCode) {
  var code = _acCurrentCode();
  if (!confirm('Remove override for ' + airlineCode + ' at ' + code + '?')) return;
  try {
    var res = await _acFetch(_AC_WORKER_URL + '/api/airline-override/' + encodeURIComponent(code) + '/' + encodeURIComponent(airlineCode), { method: 'DELETE' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    _acFlash('Override removed.', false);
    try { delete window.FIDS_AIRPORT._airlineCache[code]; window.FIDS_AIRPORT.loadAirlineOverrides(code); } catch (e) {}
    await acLoadOverrideList();
  } catch (e) {
    _acFlash('Remove failed: ' + e.message, true);
  }
}

// v24250 — the drag-drop wiring of the old airport logo upload (its drop
// zone left menu.html long ago) is gone with the Airport Logo card.

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   CUSTOMIZE TAB
   v24255 — THE LOOK OF AN AIRPORT IS SET ON THE SETTINGS PAGE (Look): the
   theme, the colours and the colour sets, the font, the row size of the
   departures and arrivals, the weather icons and the bottom of the board.
   They were here too, twice over. What stays here is what one screen has of
   its own (the row size of a baggage screen, the gate blocks, the
   background), the logo position, and the link to the Display Studio.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

// Storage key — per-airport so different airports can have different prefs
function _cuStorageKey() {
  var code = _acCurrentCode();   // reuses the helper from the airport admin section
  return 'fids_customize_' + code;
}

function _cuLoad() {
  try {
    var p = JSON.parse(localStorage.getItem(_cuStorageKey()) || 'null');
    return (p && typeof p === 'object') ? p : {};
  } catch (e) { return {}; }
}

// Keep what one click changed (the logo position, or the row size of a
// baggage screen) in this browser, over what it already holds.
// v23214 — stamped WHEN: the airport record carries its own updatedAt, and
// the board gives an older copy of this browser up when the airport has a
// newer save (applyAirportConfigToBoard). Of the older looks this copy may
// still hold, only these two are read (fidsDeviceLook in fids-core.js).
function _cuKeep(fields) {
  var prefs = _cuLoad();
  Object.keys(fields).forEach(function (k) { prefs[k] = fields[k]; });
  prefs.savedAt = Date.now();
  try { localStorage.setItem(_cuStorageKey(), JSON.stringify(prefs)); } catch (e) {}
}
// And show it here at once, without waiting for the next draw.
function _cuApplyHere() {
  try {
    if (typeof applyAirportConfigToBoard === 'function') applyAirportConfigToBoard(_acCurrentCode());
    if (typeof render === 'function') render();
  } catch (e) {}
  try { _cuPaintVisitorNote(); } catch (e) {}
}

// v23221 — whether the logo position reached the airport is said under its
// buttons: a pick kept in one browser looked saved for all of them.
function _cuSyncNote(kind) {
  var el = document.getElementById('cuCloudSyncNote');
  if (!el) return;
  var m = {
    saved:    ['#34d399', '✓ Saved for the airport.'],
    failed:   ['#f87171', '⚠ Not saved for the airport, kept in this browser only. Check the connection or sign in again, then press it once more.'],
    notAdmin: ['#fbbf24', '⚠ Kept in this browser only: an Admin, or a Manager of this airport, sets it for the airport.']
  }[kind];
  if (!m) { el.style.display = 'none'; return; }
  el.style.color = m[0];
  el.textContent = m[1];
  el.style.display = '';
}

// v23214 — the logo position is the airport's: a click is sent to the airport
// record, so every screen of the airport has it. The wait of 900 ms makes one
// save of a few clicks (the last one counts); a click still waiting for
// another airport is sent first. v24227 — by an Admin, or a Manager of that
// airport (_menuMayPublish); the worker decides each save itself.
var _cuCloudTimer = null;
var _cuCloudPending = null;   // { code, pos }
function _cuCloudSend() {
  if (_cuCloudTimer) clearTimeout(_cuCloudTimer);
  _cuCloudTimer = null;
  var held = _cuCloudPending;
  _cuCloudPending = null;
  if (!held) return;
  _acFetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(held.code), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ logoPosition: held.pos })
  }).then(function (res) { return res.ok ? res.json() : null; })
    .then(function (out) {
      if (!out || !out.config || !out.config.updatedAt || out.config.logoPosition !== held.pos) { _cuSyncNote('failed'); return; }
      _cuSyncNote('saved');
      // The copy of this browser and the airport record are the same save:
      // give both the same stamp, so neither gives way to the other.
      try {
        var key = 'fids_customize_' + held.code;
        var cur = JSON.parse(localStorage.getItem(key) || 'null') || {};
        cur.savedAt = +out.config.updatedAt;
        localStorage.setItem(key, JSON.stringify(cur));
      } catch (e) {}
    })
    .catch(function (e) {
      _cuSyncNote('failed');
      try { console.warn('[FIDS Customize] The airport did not take the logo position:', e && e.message); } catch (e2) {}
    });
}
function _cuCloudPush(code, pos) {
  if (_cuCloudPending && _cuCloudPending.code !== code) _cuCloudSend();
  if (_cuCloudTimer) clearTimeout(_cuCloudTimer);
  _cuCloudTimer = null;
  _cuCloudPending = null;
  if (!_acGetToken()) return;
  if (!_menuMayPublish(code)) { _cuSyncNote('notAdmin'); return; }
  _cuCloudPending = { code: code, pos: pos };
  _cuCloudTimer = setTimeout(_cuCloudSend, 900);
}

// Paint Customize from what this browser holds and what the airport has.
// Painting saves nothing.
function _cuPaintForm(prefs) {
  cuSetPositionUI((prefs && prefs.logoPosition) || '');
  _cuLightSize(_cuShownSize(prefs));
  try { _cuTvChoiceLocks(); } catch (eL) {}
  // Day & night: the airport's, shown (v24234)
  try { _cuPaintDayNight(); } catch (e) {}
  try { _cuPaintVisitorNote(); } catch (e) {}
  try { _cuPaintKeptSets(); } catch (e) {}
}

// v24234 — THE NIGHT LOOK OF THE AIRPORT, SHOWN HERE AND CHOSEN ON THE
// SETTINGS PAGE. Until v24234 this panel kept a Day & night schedule in this
// browser only (Customize copy, fids_daynight_IATA), so no other screen had it
// and a TV holding one ignored the colours saved for the airport. The schedule
// is the airport record now (dayNight, read by fids-core.js fidsDayNight on
// every board), and this line says what it is, with the settings page linked
// beside it (menu.html).
var _CU_DN_LOOK_NAMES = { '': 'the look chosen for the airport', 'tus-teal': 'Teal', 'tus-teal-deep': 'Deep teal', 'mist': 'Mist (light)', 'custom': 'its own colours' };
function _cuPaintDayNight() {
  var el = document.getElementById('cuDnSummary');
  if (!el) return;
  var code = (typeof _acCurrentCode === 'function') ? _acCurrentCode() : '';
  var dn = (code && typeof fidsDayNight === 'function') ? fidsDayNight(code) : null;
  var name = function (v) { return _CU_DN_LOOK_NAMES[v] || _CU_DN_LOOK_NAMES['']; };
  el.textContent = dn
    ? 'On at ' + code + ': ' + name(dn.day) + ' from ' + dn.dayStart + ', ' + name(dn.night) + ' from ' + dn.nightStart + ', airport time.'
    : 'Off at ' + (code || 'this airport') + ': the boards keep one look all day.';
}

// Logo position (Customize). v24255 — kept, though Left and Right draw the same
// board today: the band every board wears keeps the logo in its middle. The
// settings page has no such choice.
function cuSetPositionUI(pos) {
  // v24226 — Center is no longer offered: it always drew as Left. A saved
  // center is kept as it is (nothing is sent until another pill is picked),
  // and Left is lit for it, since Left is what the board shows.
  // v24236 — and Default is gone: it was never sent, so it undid nothing.
  // With no position of this screen, the pill lit is the one the board
  // draws: the position the airport keeps (its look, then its logo), else
  // Left. Lighting it saves nothing.
  var shown = pos || '';
  if (!shown) {
    try {
      var _apc = (typeof getAirportConfig === 'function' && typeof _acCurrentCode === 'function') ? getAirportConfig(_acCurrentCode()) : null;
      shown = (_apc && (_apc.logoPosition || (_apc.logo && _apc.logo.position))) || '';
    } catch (e) { shown = ''; }
  }
  if (shown !== 'right') shown = 'left';
  ['Left','Right'].forEach(function(name) {
    var el = document.getElementById('cuPos' + name);
    if (el) el.classList.toggle('active', name.toLowerCase() === shown);
  });
}
function cuSetPosition(pos) {
  if (!_acGetToken()) return;   // v24200 — staff only
  cuSetPositionUI(pos);
  _cuKeep({ logoPosition: pos });
  _cuCloudPush(_acCurrentCode(), pos);
  _cuApplyHere();
}

// v24236 — "Clear what this screen keeps for itself" (it was named Reset all
// to airport default, which it never did): clears what this browser keeps for
// the airport, its own copy of the look, its day and night schedule and its
// baggage row size, so the airport settings show here again. The airport
// itself is not changed.
function cuResetAll() {
  if (!_acGetToken()) return;   // v24200 — staff only
  try { localStorage.removeItem(_cuStorageKey()); } catch (e) {}
  try { _cuSaveBagSize(_acCurrentCode(), null); } catch (e) {}    // and the bag screen size kept for them
  _cuPaintForm({});
  try {
    var code = _acCurrentCode();
    if (typeof applyAirportConfigToBoard === 'function') applyAirportConfigToBoard(code);
  } catch (e) {}
}

// Initial paint — when Customize tab opens, show the saved values
(function _cuInitOnTabOpen() {
  var prevSwitch = window.smSwitchTab;
  window.smSwitchTab = function(tab) {
    if (typeof prevSwitch === 'function') prevSwitch(tab);
    if (tab === 'customize') { try { _cuPaintForm(_cuLoad()); } catch (e) {} }
  };
  // and again when the airport record arrives or changes, once the board has
  // taken it (applyAirportConfigToBoard, which runs right after the event)
  try { window.addEventListener('fids-airport-config-ready', function () { setTimeout(function () { try { _cuPaintForm(_cuLoad()); } catch (e) {} }, 0); }); } catch (e) {}
})();

// Expose the read function so fids-core.js can merge prefs at render time.
// v24200 — through fidsDeviceLook (fids-core.js): the copy of this browser
// layers over the airport look only while someone is signed in. On a
// signed-out screen the airport look, the cloud copy, is the look.
window.FIDS_CUSTOMIZE = {
  load: function(code) {
    try { return (typeof fidsDeviceLook === 'function') ? fidsDeviceLook(code) : null; } catch (e) { return null; }
  }
};

// v24200 — WHAT VISITORS SEE, SAID IN THE PANEL. Signed in, this screen shows
// the settings this browser keeps (fidsDeviceLook, fidsDeviceValue). Signed
// out, it shows the airport look and only the settings an editor saved while
// signed in. The note names the settings kept here that visitors do not get
// until an editor saves them again.
// v24255 — the theme, the colours, the font and the weather icons kept in a
// browser show on no screen any more, signed in or not, so there is nothing
// left to publish from here and Publish this look is gone: the settings page
// saves for the whole airport.
// v24236 — the media host, its layout and the airline logos of one browser
// left this list with Media source and the airline logo override: nothing
// reads them any more, so the note never names a setting that shows nowhere.
function _cuDeviceKeys(code) {
  var c = String(code || '').toUpperCase();
  return [
    // v24234 — no ticker text: one typed here before is shown nowhere now
    ['fids_gids_blocks', 'gate blocks'],
    ['fids_local_media', 'middle-screen media'], ['fids_gate_bg_mode', 'background mode'],
    // v24250 — no airport logo: no board reads the one of this browser now
    ['fids_custom_bg_urls', 'custom backgrounds'],
    // v24246 — the airline scene is signed for now, like the mode: one picked
    // before (or while signed out) is Auto for visitors until it is picked
    // again while signed in. Auto itself is what visitors get anyway.
    ['fids_airline_bg_pick', 'airline scene', 'auto']
  ];
}
function _cuVisitorDiff(code) {
  var out = { keys: [] };
  var c = String(code || '').toUpperCase();
  if (!c) return out;
  var marked = null;
  try { marked = JSON.parse(localStorage.getItem('fids_signed_in_keys') || 'null'); } catch (e) {}
  if (!marked || typeof marked !== 'object') marked = {};
  var has = function (k) { return Object.prototype.hasOwnProperty.call(marked, k); };
  _cuDeviceKeys(c).forEach(function (pair) {
    var v = null;
    try { v = localStorage.getItem(pair[0]); } catch (e) {}
    if (v !== null && v !== '' && v !== pair[2] && !has(pair[0])) out.keys.push(pair[1]);
  });
  return out;
}
function _cuPaintVisitorNote() {
  var el = document.getElementById('cuVisitorNote');
  if (!el) return;
  var code = _acCurrentCode();
  if (!_acGetToken() || !code) { el.style.display = 'none'; return; }
  var d = _cuVisitorDiff(code);
  if (!d.keys.length) { el.style.display = 'none'; return; }
  var txt = document.getElementById('cuVisitorNoteText');
  if (txt) txt.textContent = 'Visitors do not see all you see here. Kept here but not shown to visitors until an editor saves it again while signed in: ' + d.keys.join(', ') + '.';
  el.style.display = '';
}

// v218.37: force a re-apply of the airport config NOW that FIDS_CUSTOMIZE
// is available. Without this, if menu.js loaded after fids-core.js's first
// applyAirportConfigToBoard() call (which is the normal load order),
// _userCfg was null at that moment and the theme fell back to the builtin
// default (navy) — staying that way until a user interaction triggered
// another apply. Symptom: page opens navy, switches to correct theme
// only when the user clicks Customize. This re-apply runs once on
// menu.js load and once on DOMContentLoaded for safety.
(function _ensureThemeReapplyAfterCustomizeReady() {
  function _reapply() {
    try {
      var _code = null;
      var _sel = document.getElementById('apSel');
      if (_sel && _sel.value) _code = _sel.value.trim().toUpperCase();
      if (!_code) {
        try {
          var _params = new URLSearchParams(window.location.search);
          _code = (_params.get('ap') || _menuHostAirport() || '').toUpperCase();
        } catch (e) {}
      }
      if (!_code) _code = (window._gateIata || 'YQM').toUpperCase();
      if (typeof applyAirportConfigToBoard === 'function') {
        applyAirportConfigToBoard(_code);
      }
    } catch (e) {}
  }
  // Fire immediately (menu.js is loaded — this very file is running)
  _reapply();
  // Also fire on DOMContentLoaded if it hasn't happened yet, just in case
  // the apSel value gets populated slightly later.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _reapply, { once: true });
  }
})();


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   SEARCH — multi-field flight finder
   Searches today's loaded departures + arrivals. Matches:
     • Flight # exact or prefix      (AC1606, 1606)
     • Airline code                  (AC, WS, PD)
     • Destination IATA              (YYZ, YUL)
     • Destination city name         (toronto, montreal)
   Returns up to 8 matches as a clickable list. Click → jumps to gate or
   carousel as appropriate, or shows "currently not at a gate" if no
   gate is assigned yet.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

var _searchDebounceTimer = null;

// v24200 (review) — feed and typed text, escaped before it goes into markup
function _menuEsc(v) {
  if (typeof fidsEscHtml === 'function') return fidsEscHtml(v);
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\x22/g, '&quot;').replace(/\x27/g, '&#39;');
}
// v24200 (review) — an element of the visitor bar that holds store words is
// marked with their language (and the direction, for Arabic)
function _menuBarLangOn(el) {
  try {
    if (el && typeof BoardStrings !== 'undefined' && BoardStrings.setLang && typeof fidsBarLang === 'function') BoardStrings.setLang(el, fidsBarLang());
  } catch (e) {}
}
// v24200 (review) — the Show only lists and Find a Flight again in the
// languages of the board when they change; the words of the markup follow by
// themselves (BoardStrings.applyStatic)
try {
  if (typeof BoardStrings !== 'undefined' && BoardStrings.onLangs) {
    BoardStrings.onLangs(function () {
      try { if (document.getElementById('menuFilterTerminal')) _menuFillScreenFilters(); } catch (e) {}
      try {
        var _q = document.getElementById('menuFlightSearch');
        if (_q && _q.value) _searchFlightNow();
      } catch (e) {}
    });
  }
} catch (e) {}

function menuSearchFlight() {
  // Debounce so we don't filter on every keystroke
  if (_searchDebounceTimer) clearTimeout(_searchDebounceTimer);
  _searchDebounceTimer = setTimeout(_searchFlightNow, 150);
}

function _searchFlightNow() {
  _searchDebounceTimer = null;
  var input = document.getElementById('menuFlightSearch');
  var resultEl = document.getElementById('menuFlightResult');
  var emptyEl = document.getElementById('menuFlightEmpty');
  if (!input || !resultEl) return;

  // v24233 — the matches of the last search go first: Enter after No
  // results, or after the field is emptied, opens nothing (menuSearchPickFirst)
  window._searchMatches = [];
  var q = (input.value || '').trim().toUpperCase();
  if (q.length < 1) {
    resultEl.innerHTML = '';
    if (emptyEl) emptyEl.style.display = '';
    return;
  }

  // Pull live data from the in-memory flight stores. Prefer global `data`
  // (always set by fetchLive), fall back to window.flightsDep/Arr (set by
  // FIDS main render only). This way Search works on FIDS, GIDS, and BIDS
  // pages alike.
  var deps, arrs;
  try {
    deps = (typeof data !== 'undefined' && data && data.dep) ? data.dep :
           (window.flightsDep || window._flightsDep || window.depList || []);
    arrs = (typeof data !== 'undefined' && data && data.arr) ? data.arr :
           (window.flightsArr || window._flightsArr || window.arrList || []);
  } catch (e) {
    deps = window.flightsDep || [];
    arrs = window.flightsArr || [];
  }

  // v24233 — WHAT FINDS A FLIGHT. Its number, read without spaces and
  // dashes (AC 1606, ac-1606, AC1606 and 1606 all find AC1606), and every
  // number it is sold under (_fidsRowSellers in fids-core.js); its airline
  // code; the code of the airport at the other end (YYZ: the code of the row,
  // never one read from its city, which never matched); and that city in
  // English or in the languages of the board, accents aside (the helpers of
  // fids-core.js: fidsRowPlaceCodes, fidsRowPlaceNames, fidsSearchKey). All
  // from the flights already loaded.
  var qFlat = q.replace(/[\s\-\u2010-\u2015]+/g, '');
  var qCode = q.replace(/\s+/g, '');
  var qCity = (typeof fidsSearchKey === 'function') ? fidsSearchKey(q) : q;
  var matches = [];
  function flat(v) { return String(v == null ? '' : v).toUpperCase().replace(/[\s\-\u2010-\u2015]+/g, ''); }
  function matchOne(f, dir) {
    if (!f) return;
    var sellers = (typeof _fidsRowSellers === 'function') ? _fidsRowSellers(f) : [{ flight: f.flight, airline: f.airline }];
    var byFlight = !!qFlat && sellers.some(function (s) {
      var flight = flat(s && s.flight);
      if (!flight) return false;
      return flight.indexOf(qFlat) === 0
        || flight.replace(/^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])(?=[0-9])/, '').indexOf(qFlat) === 0
        || String((s && s.airline) || '').toUpperCase() === qFlat;
    });
    var city = String((dir === 'dep' ? f.dest : f.origin) || '');
    var codes = (typeof fidsRowPlaceCodes === 'function') ? fidsRowPlaceCodes(f) : [String(f._locIata || '').toUpperCase()];
    var names = (typeof fidsRowPlaceNames === 'function') ? fidsRowPlaceNames(f) : [city.toUpperCase()];
    if (
      byFlight ||
      (!!qCode && codes.indexOf(qCode) !== -1) ||
      (!!qCity && names.some(function (n) { return n.indexOf(qCity) !== -1; }))
    ) {
      matches.push({ f: f, dir: dir });
    }
  }
  deps.forEach(function(f) { matchOne(f, 'dep'); });
  arrs.forEach(function(f) { matchOne(f, 'arr'); });

  // De-dup by flight#+dir
  var seen = {};
  matches = matches.filter(function(m) {
    var k = (m.f.flight || '') + '|' + m.dir;
    if (seen[k]) return false;
    seen[k] = true;
    return true;
  });
  matches = matches.slice(0, 8);

  // v24233 — something typed: the note to start typing goes, found or not
  // (it read Start typing under No results)
  if (emptyEl) emptyEl.style.display = 'none';
  // v24200 (review) — the words of a result are store words in the lead
  // language of the board (fidsBarResult, fidsBarNoMatch in fids-core.js),
  // and what the feed or the visitor typed is escaped before it is markup
  if (typeof _menuBarLangOn === 'function') _menuBarLangOn(resultEl);
  if (!matches.length) {
    var _none = (typeof fidsBarNoMatch === 'function') ? fidsBarNoMatch(input.value || '') : '';
    resultEl.innerHTML = '<div style="font-size:12px;color:#9ca3af;padding:8px;">' + _none + '</div>';
    return;
  }

  var html = '';
  matches.forEach(function(m, idx) {
    var f = m.f;
    var dir = m.dir;
    var flight = f.flight || '?';
    var loc = (dir === 'dep' ? f.dest : f.origin) || '—';
    var iata = String(f._locIata || '').toUpperCase();
    var locDisplay = iata && !loc.toUpperCase().includes(iata) ? loc + ' (' + iata + ')' : loc;
    var gate = f.gate || '';
    var belt = f._belt || '';
    var arrow = dir === 'dep' ? '→' : '←';
    var dirColor = dir === 'dep' ? '#3b82f6' : '#10b981';
    // Departures show their gate; arrivals show their synthesized BIDS belt.
    // Belt may be terminal-composed ("1-4"): Terminal 1 · Belt 4, so the
    // passenger knows which terminal to walk to.
    var _r = (typeof fidsBarResult === 'function') ? fidsBarResult(dir, gate, belt) : { tag: '', where: '', none: false };
    var gateLabel = _r.none ? '<span style="color:#f59e0b;">' + _r.where + '</span>' : _r.where;
    html += '<div class="menu-search-result" onclick="menuSearchPick(' + idx + ')" data-idx="' + idx + '" '
          + 'style="display:flex;align-items:center;gap:10px;padding:10px;border:1px solid #374151;border-radius:6px;margin-bottom:6px;cursor:pointer;background:#1f2937;transition:background .15s;" '
          + 'onmouseover="this.style.background=\'#2c3a4f\'" onmouseout="this.style.background=\'#1f2937\'">'
          + '<span style="font-size:10px;font-weight:700;padding:3px 7px;border-radius:3px;background:' + dirColor + ';color:#fff;letter-spacing:.5px;">' + _r.tag + '</span>'
          + '<span style="font-weight:700;color:#fff;font-variant-numeric:tabular-nums;width:80px;">' + _menuEsc(flight) + '</span>'
          + '<span style="flex:1;color:#fff;">' + arrow + ' ' + _menuEsc(locDisplay) + '</span>'
          + '<span style="font-size:11px;color:#9ca3af;">' + gateLabel + '</span>'
          + '</div>';
  });
  resultEl.innerHTML = html;
  // Stash the match list for click handlers
  window._searchMatches = matches;
}

function menuSearchPickFirst() {
  // v24233 — Enter pressed before the pause after the last key: that search
  // runs first, so Enter opens what was typed, never the search before it
  if (_searchDebounceTimer) { clearTimeout(_searchDebounceTimer); _searchFlightNow(); }
  if (window._searchMatches && window._searchMatches.length) {
    menuSearchPick(0);
  }
}

function menuSearchPick(idx) {
  var m = (window._searchMatches || [])[idx];
  if (!m) return;
  closeOverlayMenu();
  _navigateToFlight(m.f, m.dir);
}

function _navigateToFlight(f, dir) {
  var ap = '';
  try { ap = document.getElementById('apSel').value || ''; } catch (e) {}
  if (!ap) return;
  var gate = f.gate || '';
  var belt = f._belt || '';
  var flight = f.flight || '';
  var loc = (dir === 'dep' ? f.dest : f.origin) || '';
  var iata = String(f._locIata || '').toUpperCase();
  var locDisplay = iata && !loc.toUpperCase().includes(iata) ? loc + '-' + iata : loc;

  // Departures need a gate; arrivals need a belt (synthesized in normalize()
  // when ADB doesn't provide one — see v218.18 belt logic in fids-core.js).
  if (dir === 'dep') {
    // v24143 — at an airport whose feed gives no gate numbers (YYG), the gate
    // screen is picked by flight (_gateFlightPicks in fids-core.js): open that
    // flight. Where any departure has a gate, a row without one still says so.
    var _noGates = false;
    try { _noGates = (typeof data !== 'undefined') && data && Array.isArray(data.dep) && data.dep.length > 0 && !data.dep.some(function (r) { return r && r.gate && r.gate !== '—'; }); } catch (e) {}
    if ((!gate || gate === '—') && _noGates && flight) {
      window.location.href = _menuBoardUrl(ap, 'gids', { gate: flight });
      return;
    }
    if (!gate || gate === '—') {
      // v24200 (review) — said in the store words (fidsBarNotYet in fids-core.js)
      _flightToast(typeof fidsBarNotYet === 'function' ? fidsBarNotYet('dep', flight, locDisplay) : flight);
      return;
    }
    window.location.href = _menuBoardUrl(ap, 'gids', { gate: gate });
  } else {
    if (!belt) {
      _flightToast(typeof fidsBarNotYet === 'function' ? fidsBarNotYet('arr', flight, locDisplay) : flight);
      return;
    }
    window.location.href = _menuBoardUrl(ap, 'bids', { belt: belt });
  }
}

function _flightToast(msg) {
  var t = document.getElementById('_flightToast');
  if (!t) {
    t = document.createElement('div');
    t.id = '_flightToast';
    t.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:#1f2937;color:#fff;padding:12px 20px;border-radius:6px;border:1px solid #f59e0b;box-shadow:0 4px 12px rgba(0,0,0,.5);font-size:14px;z-index:99999;max-width:90%;text-align:center;';
    document.body.appendChild(t);
  }
  if (typeof _menuBarLangOn === 'function') _menuBarLangOn(t);
  t.textContent = msg;
  t.style.display = '';
  setTimeout(function() { if (t) t.style.display = 'none'; }, 4000);
}


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   ROW SIZE OF A BAGGAGE SCREEN (Customize)
   v24255 — the row size of the departures and arrivals boards is the
   airport's, set on the settings page (Look, Row size). A baggage screen
   keeps a size of its own, and only these buttons set it, so they show on a
   baggage screen only (menu.css, #cuBagSize) and change that screen only. A
   baggage TV with a size on its line in the Screens list takes that one
   (_cuTvChoiceLocks).
   THE BAGGAGE SCREENS DRAW THE SAME AT ALL THREE TODAY: the hall board and
   the belt sign (bidsv3) size their rows by the room they have. The 68, 98
   and 132 px rows belong to the sign before them. The panel says so.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function cuSetSize(size) {
  // v24200 — staff only
  if (!_acGetToken() || !_cuOnBags()) return;
  // v24246 — a baggage TV with its own row size on its line in the Screens list
  if (typeof _fidsTvBagSize === 'function' && _fidsTvBagSize()) return;
  _cuLightSize(size);
  _applyLogoSize(size);
  // v24200 (review) — and it goes on showing when staff sign out
  try { _cuSaveBagSize(_acCurrentCode(), size); } catch (e) {}
  _cuKeep({ logoSize: size });
  _cuApplyHere();
}

// v24200 (review) — THE ROW SIZE OF A BAG SCREEN GOES ON SHOWING WHEN STAFF
// SIGN OUT. The size picked on a bag screen is kept in the Customize copy of
// this browser, which shows only while someone is signed in (fidsDeviceLook).
// It is also kept under fids_bag_size_IATA, signed for like the Day and night
// schedule (fidsDeviceMark), and a signed-out bag screen takes it
// (fidsBagRowSize in fids-core.js). Editors only: a viewer pick stays in the
// Customize copy and shows only while signed in.
function _cuSaveBagSize(code, size) {
  if (!code || typeof fidsCanEdit !== 'function' || !fidsCanEdit()) return false;
  var key = 'fids_bag_size_' + String(code).toUpperCase();
  try {
    if (size === 'small' || size === 'medium' || size === 'large') {
      localStorage.setItem(key, size);
      if (typeof fidsDeviceMark === 'function') fidsDeviceMark(key);
    } else {
      localStorage.removeItem(key);
      if (typeof fidsDeviceUnmark === 'function') fidsDeviceUnmark(key);
    }
  } catch (e) { return false; }
  return true;
}

function _cuLightSize(size) {
  ['Small','Medium','Large'].forEach(function(name) {
    var el = document.getElementById('cuSize' + name);
    if (el) el.classList.toggle('active', name.toLowerCase() === size);
  });
}

// v24199 — the bags page keeps the size of its own device (applyAirportConfigToBoard)
function _cuOnBags() {
  try { return !!(document.body && document.body.dataset && document.body.dataset.page === 'bids'); } catch (e) { return false; }
}

// v24199 — the size this baggage screen shows, as applyAirportConfigToBoard
// draws it: the one on its line in the Screens list (v24246), else the pick of
// this browser, else the size kept for this screen (v24200), else the start size.
function _cuShownSize(prefs) {
  try {
    var tv = (typeof _fidsTvBagSize === 'function') ? _fidsTvBagSize() : '';
    if (tv) return tv;
    var own = prefs && prefs.logoSize;
    if (own === 'small' || own === 'medium' || own === 'large') return own;
    var code = _acCurrentCode();
    return fidsBagRowSize(code) || _fidsRowSize(code, null, null);
  } catch (e) { return 'small'; }
}

function _applyLogoSize(size) {
  // ONE SOURCE OF TRUTH for the tier heights: the CSS, keyed on
  // body[data-fids-logo-size]. flight-display.css pins the board at 36/42/48 (v24186) and
  // baggage-display.css pins the bags screen at 68/98/132, each with height,
  // min-height and max-height locked !important — a set height no matter what.
  //
  // This function used to ALSO write --fids-logo-size/--fids-row-h on :root,
  // with a different set of numbers (44/52/60). Those never took effect,
  // because the CSS declares the same variables on `body` with !important and
  // a body declaration out-ranks an inherited :root one — so the pills read as
  // dead controls while a stale second set of numbers sat in the DOM looking
  // authoritative. Clear them and let the tier own the geometry.
  try {
    document.documentElement.style.removeProperty('--fids-logo-size');
    document.documentElement.style.removeProperty('--fids-row-h');
  } catch (e) {}
  var _prevSize = document.body.dataset.fidsLogoSize || '';
  document.body.dataset.fidsLogoSize = size || 'small';
  // v24186 — a CHANGE of tier rebuilds the rows. The text, the wordmarks and the
  // airline column now grow with the tier, and the fitters that already ran only
  // ever shrink from what they found (and keep it), so the board starts again
  // from the new tier: the columns first (the stretch reads the tier), then the
  // rows. The same tier again does nothing.
  if (_prevSize !== document.body.dataset.fidsLogoSize) {
    try {
      if (typeof _fidsDestColumn === 'function') _fidsDestColumn();
      if (typeof _lastTbodyHtml !== 'undefined') _lastTbodyHtml = '';
      if (typeof render === 'function') render();
    } catch (e2) {}
  }
}

// v24199 — the size at page load is applied by the board itself
// (applyAirportConfigToBoard in fids-core, at boot and whenever the airport
// config arrives or changes). The pass that sat here read this device only,
// 600 ms in, for the airport the picker named before the boot had set it, and
// put the board on Small when that copy had no size.


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   COLOUR SETS THIS BROWSER HOLDS (Customize)
   v24255 — the colour sets of an airport are made, used and removed on the
   settings page (Look, Colours), by an Admin or a Manager of the airport.
   Until v24227 a set a Manager saved here stayed in this browser, and so did
   the sets of the older preset grid and the own colours of one screen. The
   settings page cannot see them, so the ones that are not in the list of this
   airport are offered here, to whoever may change it, each with one button
   that adds it to that list. That is all the list says of them: the old menu
   also copied the sets of every airport opened in this browser, so one of
   them may be in the list of another airport, or have been taken off this
   one since. Remove takes a set out of this browser alone, after a question.
   Nothing is sent before Add is pressed, the look of the boards does not
   change, and with nothing to offer nothing shows.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

// The seven colours of a set, as the boards drew a set with some missing (the
// older grid kept an accent, a ground and a text colour only).
function _cuSetColours(p) {
  var c = (p && p.colors) || p || {};
  var hex = function (v, other) { return /^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : other; };
  var bg = hex(c.bg, '#0c0c0e');
  return {
    accent: hex(c.accent, '#eab308'), hdr: hex(c.hdr, '#27272a'), hdrText: hex(c.hdrText, '#ffffff'), bg: bg,
    rowOdd: hex(c.rowOdd, bg), rowEven: hex(c.rowEven, hex(c.bg, '#111827')), text: hex(c.text, '#ffffff')
  };
}
function _cuSetName(v) { return String(v || '').replace(/\s+/g, ' ').trim().slice(0, 40); }
function _cuKeptSets(code) {
  var cfg = null;
  try { cfg = (typeof getAirportConfig === 'function') ? getAirportConfig(code) : null; } catch (e) {}
  // no record: either none is saved for the airport (null in the cache), or it is not read yet
  if (!cfg) {
    try { if (_airportConfigCache[code] !== null) return []; } catch (e) { return []; }
    cfg = {};
  }
  var read = function (key) { try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v || null; } catch (e) { return null; } };
  var ids = {}, looks = {}, out = [];
  var look = function (p) { return JSON.stringify([_cuSetName(p.name).toLowerCase(), _cuSetColours(p)]); };
  var seen = function (p) { if (p.id) ids[p.id] = 1; looks[look(p)] = 1; };
  (Array.isArray(cfg.presets) ? cfg.presets : []).forEach(function (p) { if (p) seen(p); });
  ['fids_presets', 'fids_user_presets'].forEach(function (key) {
    var list = read(key);
    (Array.isArray(list) ? list : []).forEach(function (p) {
      if (!p || !p.id || ids[p.id] || looks[look(p)]) return;
      seen(p);
      out.push({ id: String(p.id), name: _cuSetName(p.name) || 'No name', colors: _cuSetColours(p), savedAt: +p.savedAt || Date.now() });
    });
  });
  // the own colours this screen used, when no set and not the airport has them
  var mine = (read('fids_customize_' + code) || {}).customColors;
  if (mine && typeof mine === 'object') {
    var same = JSON.stringify(_cuSetColours(mine));
    var known = (Array.isArray(cfg.presets) ? cfg.presets : []).concat(out, cfg.customColors ? [cfg.customColors] : [])
      .some(function (p) { return p && JSON.stringify(_cuSetColours(p)) === same; });
    if (!known) out.push({ id: 'p_screen_' + code, name: 'Colours of one screen', colors: _cuSetColours(mine), savedAt: Date.now() });
  }
  return out;
}
var _cuKeptSaid = null;       // { code, text, bad } — what the last press did
var _cuKeptBusy = false;
function _cuPaintKeptSets() {
  var host = document.getElementById('cuKeptSets');
  if (!host) return;
  var code = _acCurrentCode();
  var sets = (code && _acGetToken() && _menuMayPublish(code)) ? _cuKeptSets(code) : [];
  var said = (_cuKeptSaid && _cuKeptSaid.code === code) ? _cuKeptSaid : null;
  host.style.display = (sets.length || said) ? '' : 'none';
  var wasOpen = !!(host.querySelector && host.querySelector('details[open]'));
  host.textContent = '';
  var make = function (tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
  if (sets.length) {
    var box = make('details');
    if (wasOpen) box.open = true;
    box.appendChild(make('summary', 'cursor:pointer;', (sets.length === 1 ? 'This browser holds one colour set' : 'This browser holds ' + sets.length + ' colour sets') + ' that ' + (sets.length === 1 ? 'is' : 'are') + ' not in the list of ' + code + '.'));
    sets.forEach(function (p) {
      var row = make('div', 'display:flex;align-items:center;gap:8px;margin-top:6px;');
      var bar = make('span', 'display:inline-flex;flex:0 0 auto;border:1px solid #6b7280;border-radius:4px;overflow:hidden;');
      [p.colors.bg, p.colors.rowOdd, p.colors.rowEven, p.colors.text].forEach(function (c) { bar.appendChild(make('span', 'width:12px;height:16px;background:' + c + ';')); });
      row.appendChild(bar);
      row.appendChild(make('span', 'flex:1;font-size:13px;overflow-wrap:anywhere;', p.name));
      var add = make('button', '', 'Add to ' + code);
      add.type = 'button';
      add.className = 'sm-btn sm-btn-sm';
      add.disabled = _cuKeptBusy;
      add.onclick = function () { cuAddKeptSet(p.id); };
      row.appendChild(add);
      // in the ink of the words beside it: it reads on the bar and in either console
      var drop = make('button', 'background:transparent;color:inherit;border:1px solid currentColor;', 'Remove');
      drop.type = 'button';
      drop.className = 'sm-btn sm-btn-sm';
      drop.title = 'From this browser only';
      drop.disabled = _cuKeptBusy;
      drop.onclick = function () { cuDropKeptSet(p.id); };
      row.appendChild(drop);
      box.appendChild(row);
    });
    host.appendChild(box);
  }
  if (said) host.appendChild(make('div', 'margin-top:6px;color:' + (said.bad ? '#f87171' : '#34d399') + ';', said.text));
}
// The sets of an airport are one list, sent whole: read it, add this one.
function cuAddKeptSet(id) {
  var code = _acCurrentCode();
  if (_cuKeptBusy || !_acGetToken() || !_menuMayPublish(code)) return;
  var set = _cuKeptSets(code).filter(function (p) { return p.id === id; })[0];
  if (!set) return;
  var url = _AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code);
  var end = function (text, bad) {
    _cuKeptBusy = false;
    _cuKeptSaid = { code: code, text: text, bad: !!bad };
    try { _cuPaintKeptSets(); } catch (e) {}
  };
  var asked = set.name, name = asked;
  _cuKeptBusy = true;
  _cuPaintKeptSets();
  return fetch(url, { cache: 'no-cache' })
    .then(function (res) {
      if (res.status === 404) return {};   // nothing saved for the airport yet
      if (!res.ok) throw new Error('read HTTP ' + res.status);
      return res.json();
    })
    .then(function (cfg) {
      var list = (cfg && Array.isArray(cfg.presets) ? cfg.presets : []).filter(function (p) { return p && p.id !== set.id; });
      // one name, one set, as on the settings page: a name in use gets a number
      var used = list.map(function (p) { return _cuSetName(p.name).toLowerCase(); });
      for (var n = 2; used.indexOf(name.toLowerCase()) >= 0; n++) name = asked.slice(0, 36) + ' ' + n;
      set.name = name;
      return _acFetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ presets: list.concat(set) }) });
    })
    .then(function (res) { return res.ok ? res.json() : null; })
    .then(function (out) {
      var kept = out && out.config && Array.isArray(out.config.presets) && out.config.presets.some(function (p) { return p && p.id === set.id; });
      if (!kept) throw new Error('not kept');
      // this screen reads the airport again, so the set leaves this list
      return (typeof refreshAirportConfig === 'function') ? refreshAirportConfig(code) : null;
    })
    .then(function () { end('✓ "' + name + '" is now one of the colour sets of ' + code + ' on the settings page (Look, Colours). The boards did not change.'); })
    .catch(function () { end('⚠ "' + asked + '" was not added. Check the connection or sign in again, then press it once more.', true); });
}
// Take one out of this browser: the set, the repeats of it that the list does
// not show, and the own colours of this screen when they are the same seven.
// Nothing is sent, and no board reads what goes.
function cuDropKeptSet(id) {
  var code = _acCurrentCode();
  if (_cuKeptBusy || !_acGetToken() || !_menuMayPublish(code)) return;
  var set = _cuKeptSets(code).filter(function (p) { return p.id === id; })[0];
  if (!set || !confirm('Remove "' + set.name + '" from this browser? It cannot be brought back here. The colour sets of the airports and the boards stay as they are.')) return;
  var look = function (p) { return JSON.stringify([_cuSetName(p.name).toLowerCase() || 'no name', _cuSetColours(p)]); };
  var gone = look(set), read = function (key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } };
  var text = '"' + set.name + '" is no longer in this browser.', bad = false;
  try {
    var mine = 'fids_customize_' + code, own = read(mine);
    if (own && own.customColors && JSON.stringify(_cuSetColours(own.customColors)) === JSON.stringify(set.colors)) {
      delete own.customColors;
      localStorage.setItem(mine, JSON.stringify(own));
    }
    ['fids_presets', 'fids_user_presets'].forEach(function (key) {
      var list = read(key);
      if (!Array.isArray(list)) return;
      var left = list.filter(function (p) { return !p || !p.id || (String(p.id) !== id && look(p) !== gone); });
      if (left.length !== list.length) localStorage.setItem(key, JSON.stringify(left));
    });
  } catch (e) { bad = true; text = '⚠ "' + set.name + '" was not removed: this browser did not save the change.'; }
  _cuKeptSaid = { code: code, text: text, bad: bad };
  _cuPaintKeptSets();
}

// When the Customize tab opens, draw what is set elsewhere and shown here
(function _cuInitPanels() {
  var prevSwitch = window.smSwitchTab;
  window.smSwitchTab = function(tab) {
    if (typeof prevSwitch === 'function') prevSwitch(tab);
    if (tab === 'customize') {
      try {
        if (typeof cuRenderGidsBlocks === 'function') cuRenderGidsBlocks();
        if (typeof cuRenderTicker === 'function') cuRenderTicker();
        if (typeof lmRenderList === 'function') lmRenderList();
        if (window.EditorRoles && typeof window.EditorRoles.apply === 'function') window.EditorRoles.apply();
        // (cuVideoStatus updater removed in v113 — widget gone)
      } catch (e) {}
    }
  };
})();

// ─── GIDS GATE BLOCKS UI (decoration layer for the gate screen) ───────────
// Thin UI over window.GIDSBlocks. Toggles/reorders the aircraft, ad, and
// map columns and asks the engine to rebuild. Fully self-contained and
// fails silently if the blocks module isn't present.
(function _cuGidsBlocksUI() {
  var LABELS = { aircraft: 'Aircraft info', media: 'Advertisement', map: 'Map & weather' };

  function _gateRebuild() {
    try { if (typeof requestGateRebuild === 'function') requestGateRebuild(); } catch (e) {}
  }

  window.cuRenderGidsBlocks = function () {
    var host = document.getElementById('cuGidsBlocks');
    if (!host || !window.GIDSBlocks) return;
    var cfg = window.GIDSBlocks.get();
    // v24231 — a paired TV with its own blocks on its line in the Screens
    // list: they are shown, and changed there (the tick boxes here wait).
    // v24246 — and their order, when its line has one (the arrows wait too)
    var listed = typeof window.GIDSBlocks.fromScreen === 'function' && window.GIDSBlocks.fromScreen();
    var ordered = listed && typeof window.GIDSBlocks.orderFromScreen === 'function' && window.GIDSBlocks.orderFromScreen();
    var html = listed
      ? '<div id="cuGidsBlocksTv" style="font-size:12px;color:#9ca3af;margin-bottom:6px;">' + _CU_TV_SET +
          (ordered ? ' This TV is in the Screens list: its gate blocks and their order are set on its line there.'
            : ' This TV is in the Screens list: its gate blocks are set on its line there. The arrows here still order them.') + '</div>'
      : '';
    var arrowOff = ordered ? ' disabled title="' + _CU_TV_SET + '"' : '';
    cfg.order.forEach(function (name, i) {
      var on = !!cfg.enabled[name];
      html +=
        '<div style="display:flex;align-items:center;gap:8px;padding:7px 10px;margin-bottom:6px;' +
          'background:var(--console-surface,#1f2430);border:1px solid var(--console-border,#374151);border-radius:6px;">' +
          '<label style="display:flex;align-items:center;gap:8px;flex:1;cursor:pointer;font-size:13px;">' +
            '<input type="checkbox" ' + (on ? 'checked' : '') + (listed ? ' disabled' : '') +
              ' style="width:16px;height:16px;cursor:pointer;"' +
              ' onchange="cuToggleGidsBlock(\'' + name + '\')">' +
            '<span>' + (LABELS[name] || name) + '</span>' +
          '</label>' +
          '<button class="sm-pill"' + (ordered ? arrowOff : ' title="Move up" ' + (i === 0 ? 'disabled' : '')) +
            ' onclick="cuMoveGidsBlock(\'' + name + '\',-1)" style="padding:2px 8px;' + (ordered ? 'opacity:0.4;' : '') + '">▲</button>' +
          '<button class="sm-pill"' + (ordered ? arrowOff : ' title="Move down" ' + (i === cfg.order.length - 1 ? 'disabled' : '')) +
            ' onclick="cuMoveGidsBlock(\'' + name + '\',1)" style="padding:2px 8px;' + (ordered ? 'opacity:0.4;' : '') + '">▼</button>' +
        '</div>';
    });
    host.innerHTML = html;
  };

  window.cuToggleGidsBlock = function (name) {
    if (!window.GIDSBlocks) return;
    if (typeof window.GIDSBlocks.fromScreen === 'function' && window.GIDSBlocks.fromScreen()) return;
    var cfg = window.GIDSBlocks.get();
    cfg.enabled[name] = !cfg.enabled[name];
    window.GIDSBlocks.set(cfg);
    window.cuRenderGidsBlocks();
    _gateRebuild();
  };

  window.cuMoveGidsBlock = function (name, dir) {
    if (!window.GIDSBlocks) return;
    // v24246 — the order of a TV that has its own on its line in the Screens list waits
    if (typeof window.GIDSBlocks.orderFromScreen === 'function' && window.GIDSBlocks.orderFromScreen()) return;
    var cfg = window.GIDSBlocks.get();
    var i = cfg.order.indexOf(name);
    var j = i + dir;
    if (i < 0 || j < 0 || j >= cfg.order.length) return;
    var tmp = cfg.order[i];
    cfg.order[i] = cfg.order[j];
    cfg.order[j] = tmp;
    // the blocks a TV has on its line are not this browser's to keep: its order only
    var listed = typeof window.GIDSBlocks.fromScreen === 'function' && window.GIDSBlocks.fromScreen();
    window.GIDSBlocks.set(listed ? { order: cfg.order } : cfg);
    window.cuRenderGidsBlocks();
    _gateRebuild();
  };

  window.cuResetGidsBlocks = function () {
    if (!window.GIDSBlocks) return;
    window.GIDSBlocks.reset();
    window.cuRenderGidsBlocks();
    _gateRebuild();
  };
})();

// ─── TICKER MESSAGES (v24234: the airport record, shown here) ─────────────
// Until v24234 this panel let staff type one message for the scrolling bar,
// kept in this browser (fids_ticker_custom) in one language. The messages of
// an airport are picked on the settings page now, from ready-made ones in all
// nine board languages (tickerMessages in the airport record, fids-core.js
// _fidsTickerPicks), and this line says how many are on. A message typed
// before is left where it was kept, and shown nowhere.
var _CU_TICKER_NAMES = {
  'winter-delays': 'Winter weather may cause delays', 'de-icing': 'De-icing may delay departures',
  'flight-delays': 'Some flights may be delayed', 'welcome-city': 'Welcome to the city',
  'security-time': 'Allow extra time for security', 'belongings-check': 'Check you have your belongings',
  'thanks-patience': 'Thank you for your patience', 'pleasant-journey': 'Have a pleasant journey'
};
window.cuRenderTicker = function () {
  var el = document.getElementById('cuTickerSummary');
  if (!el) return;
  var code = (typeof _acCurrentCode === 'function') ? _acCurrentCode() : '';
  var ids = (code && typeof _fidsTickerPicks === 'function') ? _fidsTickerPicks(code) : [];
  el.textContent = ids.length
    ? 'On at ' + code + ': ' + ids.map(function (id) { return _CU_TICKER_NAMES[id] || id; }).join('; ') + '.'
    : 'None at ' + (code || 'this airport') + ': the boards show the standard lines only.';
};

// ─── MIDDLE-SCREEN MEDIA UI (decoration layer, admin) ─────────────────────
// Thin UI over window.LocalMedia — paste YouTube / video / image URLs that
// the existing gate player picks up via the wrapped FIDS_MEDIA seam.
(function _lmUI() {
  function _flash(msg, bad) {
    var f = document.getElementById('lmFlash');
    if (!f) return;
    f.textContent = msg || '';
    f.style.color = bad ? '#f87171' : '#4ade80';
    if (msg) setTimeout(function () { if (f.textContent === msg) f.textContent = ''; }, 3000);
  }

  window.lmRenderList = function () {
    var host = document.getElementById('lmList');
    if (!host || !window.LocalMedia) return;
    var items = window.LocalMedia.list();
    if (!items.length) {
      host.innerHTML = '<div style="font-size:11px;color:#6b7280;font-style:italic;">No middle-screen media yet.</div>';
      return;
    }
    host.innerHTML = items.map(function (r) {
      var kind = (window.LocalMedia.parseUrl(r.url) || {});
      var tag = kind.source === 'youtube' ? (kind.ytType === 'playlist' ? 'YouTube playlist' : 'YouTube') : (kind.type === 'image' ? 'Image' : 'Video');
      var name = (r.label || r.url).replace(/</g, '&lt;');
      return '<div style="display:flex;align-items:center;gap:8px;padding:7px 10px;margin-bottom:6px;' +
        'background:var(--console-surface,#1f2430);border:1px solid var(--console-border,#374151);border-radius:6px;">' +
        '<div style="flex:1;min-width:0;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
        name + ' <span style="color:#9ca3af;font-size:10px;">· ' + tag + ' · ' + (r.airline || 'ALL') + (r.loop ? ' · loop' : '') + '</span></div>' +
        '<button class="sm-pill" style="padding:2px 8px;" onclick="lmAdjust(\'' + r.id + '\')">Adjust</button>' +
        '<button class="sm-pill" style="padding:2px 8px;" onclick="lmRemove(\'' + r.id + '\')">Remove</button>' +
        '</div>';
    }).join('');
  };

  window.lmAdjust = function (id) {
    if (window.MediaAdjust && window.MediaAdjust.open) window.MediaAdjust.open(id);
    else alert('Adjust panel not loaded.');
  };

  window.lmAdd = function () {
    if (!window.LocalMedia) return;
    var url = (document.getElementById('lmUrl') || {}).value || '';
    var label = (document.getElementById('lmLabel') || {}).value || '';
    var airline = (document.getElementById('lmAirline') || {}).value || 'ALL';
    var loop = !!(document.getElementById('lmLoop') || {}).checked;
    var res = window.LocalMedia.add(url, { label: label, airline: airline, loop: loop });
    if (!res.ok) { _flash(res.error || 'Could not add', true); return; }
    var u = document.getElementById('lmUrl'); if (u) u.value = '';
    var l = document.getElementById('lmLabel'); if (l) l.value = '';
    _flash('Added.');
    window.lmRenderList();
  };

  window.lmRemove = function (id) {
    if (!window.LocalMedia) return;
    window.LocalMedia.remove(id);
    window.lmRenderList();
  };
})();

// ─── LOGOS ─── v24250: the airport logo box of this browser (luSaveAirport,
// luClearAirport, luRender) is gone, with menuSetAirportLogo. Customize >
// Logos says where the airport logo is set: the settings page (Airport,
// Airport logo). v24236 — the airline logo override of this browser went
// before it; the Airport tab keeps the override for the whole airport, for
// its gate screens (/api/airline-override).

// v24236 — the Media source part of Customize (another address for the
// logos, Flat, Save, Use this site) is gone with js/media-base.js, which
// pointed the logos of one browser at that address (fids_media_base,
// fids_media_flat). Every logo loads from this site; a saved address is left
// where it is, unread.

// ── MEDIA ADMIN (LIBRARY + ASSIGNMENTS) ────────────────────────────────
// New unified UI replacing the simple per-airline editor. Two sub-tabs:
//   1. Library — browse, upload, and add YouTube refs to the master pool
//   2. Airlines — pick which library items each airline plays + rotation
// Backed by /api/media-library + /api/media-assignments. Admin-only.
(function _initMediaAdminV2() {
  // Working state — populated when tab opens, mutated as user edits
  var _libCache = null;          // full library doc { items: [...] }
  var _assignWorking = null;     // working copy of assignments doc
  var _libFilter = 'all';        // 'all' | 'video' | 'image'
  var _bulkMode = false;         // v218.99.17 — bulk recategorize mode
  var _bulkSelected = {};        // itemId -> true
  var _currentSubTab = 'library';
  var _currentAirline = null;
  var _pickerSlot = null;        // 'videos' | 'images' — set when picker opens
  var _pickerSelected = {};      // {itemId: true} during picker session
  // v24200 — the Media tab is shown and hidden with the other admin tabs, from
  // the session token role, continuously (_menuSyncAdminTabs, above).

  // Hook into tab switch — load fresh data when Media tab opens
  var _origSwitch = window.smSwitchTab;
  window.smSwitchTab = function(tabId) {
    if (typeof _origSwitch === 'function') _origSwitch(tabId);
    if (tabId === 'media') _onMediaTabOpen();
  };

  // v24223 — changes made to the airline lists and not saved yet. Opening
  // Media again (the menu bar fires this every time its dropdown opens) used
  // to reload the saved lists over them, so picks vanished before Save.
  var _assignDirty = false;
  function _assignTouched() {
    _assignDirty = true;
  }

  async function _onMediaTabOpen() {
    var keep = _assignDirty && _assignWorking && _assignWorking.airlines;
    try {
      _libCache = await window.FIDS_MEDIA.loadLibrary(true);
      if (!keep) {
        var assigns = await window.FIDS_MEDIA.loadAssignments(true);
        _assignWorking = JSON.parse(JSON.stringify(assigns || { airlines: {} }));
        if (!_assignWorking.airlines) _assignWorking.airlines = {};
      }
    } catch (e) {
      console.error('[media v2 open]', e);
      if (!_libCache) _libCache = { items: [] };
      if (!keep) _assignWorking = { airlines: {} };
    }
    _renderLibrary();
    if (keep && _currentAirline && _assignWorking.airlines[_currentAirline]) {
      // the airline being edited stays on screen with its unsaved changes
      var sel0 = document.getElementById('mlAssignAirline');
      if (sel0 && sel0.querySelector('option[value="' + _currentAirline + '"]')) sel0.value = _currentAirline;
      var ed0 = document.getElementById('mlAssignEditor');
      if (ed0) ed0.style.display = '';
      _renderAssignEditor();
      _assignFlash('Not saved yet. Press Save Assignments to keep it.', 'info');
      return;
    }
    // Reset assignments side
    var sel = document.getElementById('mlAssignAirline');
    if (sel) sel.value = '';
    _currentAirline = null;
    _hideAssignEditor();
  }

  // ── HTML escaping helpers ──
  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function _bytesH(b) {
    if (!b) return '';
    if (b < 1024) return b + ' B';
    if (b < 1024*1024) return (b/1024).toFixed(1) + ' KB';
    return (b/1024/1024).toFixed(1) + ' MB';
  }
  function _ytId(input, type) {
    var s = String(input || '').trim();
    if (!s) return '';
    if (type === 'playlist') {
      var m = s.match(/[?&]list=([A-Za-z0-9_-]+)/);
      if (m) return m[1];
      if (/^[A-Za-z0-9_-]{10,}$/.test(s)) return s;
      return '';
    }
    var m1 = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
    if (m1) return m1[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    return '';
  }

  // ── SUB-TAB SWITCHING ──
  window.mediaSubSwitch = function(which) {
    _currentSubTab = which;
    var libBtn = document.getElementById('mlSubLibBtn');
    var asBtn = document.getElementById('mlSubAssignBtn');
    var libPnl = document.getElementById('mlSubLib');
    var asPnl = document.getElementById('mlSubAssign');
    if (which === 'library') {
      if (libPnl) libPnl.style.display = '';
      if (asPnl) asPnl.style.display = 'none';
      if (libBtn) { libBtn.style.background = '#3b82f6'; libBtn.style.color = '#fff'; }
      if (asBtn) { asBtn.style.background = '#27272a'; asBtn.style.color = '#9ca3af'; }
    } else {
      if (libPnl) libPnl.style.display = 'none';
      if (asPnl) asPnl.style.display = '';
      if (libBtn) { libBtn.style.background = '#27272a'; libBtn.style.color = '#9ca3af'; }
      if (asBtn) { asBtn.style.background = '#3b82f6'; asBtn.style.color = '#fff'; }
    }
  };

  // ── LIBRARY: render, filter, add, upload, delete ──
  window.mediaLibFilter = function(kind) {
    _libFilter = kind;
    ['mlFilterAll','mlFilterVideo','mlFilterImage'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) {
        el.style.background = '#27272a';
        el.style.color = '#9ca3af';
      }
    });
    var active = { all:'mlFilterAll', video:'mlFilterVideo', image:'mlFilterImage' }[kind];
    var ae = document.getElementById(active);
    if (ae) { ae.style.background = '#3b82f6'; ae.style.color = '#fff'; }
    _renderLibrary();
  };

  function _renderLibrary() {
    var list = document.getElementById('mlLibraryList');
    var count = document.getElementById('mlItemCount');
    if (!list) return;
    var items = (_libCache && _libCache.items) || [];
    var filtered = items.filter(function(it) {
      if (_libFilter === 'all') return true;
      return it.type === _libFilter;
    });
    if (count) count.textContent = filtered.length + ' item' + (filtered.length === 1 ? '' : 's');
    if (filtered.length === 0) {
      list.innerHTML = '<div style="font-size:12px;color:#6b7280;font-style:italic;padding:16px;text-align:center;">No items yet. Add a YouTube link or upload a file below.</div>';
      return;
    }
    list.innerHTML = filtered.map(function(it) {
      var thumb;
      if (it.type === 'video') {
        if (it.source === 'youtube' && it.ytType === 'video') {
          thumb = '<div style="width:48px;height:32px;background:#ef4444;color:#fff;display:flex;align-items:center;justify-content:center;border-radius:3px;font-size:9px;font-weight:700;">YT</div>';
        } else if (it.source === 'youtube' && it.ytType === 'playlist') {
          thumb = '<div style="width:48px;height:32px;background:#dc2626;color:#fff;display:flex;align-items:center;justify-content:center;border-radius:3px;font-size:9px;font-weight:700;">PL</div>';
        } else {
          thumb = '<div style="width:48px;height:32px;background:#3b82f6;color:#fff;display:flex;align-items:center;justify-content:center;border-radius:3px;font-size:9px;font-weight:700;">VID</div>';
        }
      } else {
        thumb = '<img src="' + _esc(it.url || '') + '" style="width:48px;height:32px;object-fit:contain;border-radius:3px;background:#374151;" onerror="this.style.opacity=0.3">';
      }
      var meta = it.source === 'youtube'
        ? (it.ytType === 'playlist' ? 'YouTube Playlist' : 'YouTube Video') + ' · ' + (it.ytId || '').slice(0, 14)
        : (it.source === 'vecteezy' ? 'Vecteezy' : 'Upload') + ' · ' + _bytesH(it.sizeBytes || 0);
      if (it.source === 'vecteezy' && it.attribution && it.attribution.required) meta += ' · credit required';
      var label = it.label || '(no label)';
      var category = it.category || 'ads';
      var catLabels = { 'ads': 'Ads', 'airport-logo': 'Airport Logo', 'airline-logo': 'Airline Logo', 'background': 'Background' };
      var catColors = { 'ads': '#3b82f6', 'airport-logo': '#10b981', 'airline-logo': '#a855f7', 'background': '#f59e0b' };
      var catBadge = '<span style="font-size:9px;font-weight:700;letter-spacing:0.05em;padding:2px 6px;border-radius:3px;'
        + 'background:' + (catColors[category] || '#374151') + '22;'
        + 'color:' + (catColors[category] || '#9ca3af') + ';'
        + 'border:1px solid ' + (catColors[category] || '#374151') + '55;'
        + 'text-transform:uppercase;white-space:nowrap;">'
        + (catLabels[category] || category) + '</span>';
      // Playback summary — shown in small text under the meta
      // v24225 — what the gate screens do with it: a video loops unless loop
      // is set off; a picture stays its own time, or the usual 22 s
      var pb = it.playback || {};
      var pbSummary = '';
      if (it.type === 'video') {
        pbSummary = pb.loop === false ? 'Plays once' : '🔁 Loop';
      } else {
        // Image
        // 'indefinite' (the old menu choice to stay until the next flight) is the usual 22 s
        var dur = pb.duration || '';
        pbSummary = '⏱ ' + ((!dur || dur === 'indefinite') ? 'Usual (22s)' : dur === '600s' ? '10 min' : String(dur).replace(/s$/, '') + 's');
      }
      return '<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;background:#1f2937;border-radius:4px;margin-bottom:4px;">'
        + (_bulkMode
            ? '<input type="checkbox" class="ml-bulk-cb" data-item-id="' + _esc(it.id) + '" '
              + (_bulkSelected[it.id] ? 'checked' : '')
              + ' onchange="mediaLibBulkSelect(\'' + _esc(it.id) + '\', this.checked)" '
              + 'style="margin:0;flex-shrink:0;">'
            : '')
        + thumb
        + '<div style="flex:1;min-width:0;">'
        + '<div style="display:flex;align-items:center;gap:6px;">'
        +   '<div style="font-size:12px;color:#e5e7eb;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;">' + _esc(label) + '</div>'
        +   catBadge
        + '</div>'
        + '<div style="font-size:10px;color:#9ca3af;">' + _esc(meta) + (pbSummary ? ' · ' + _esc(pbSummary) : '') + '</div>'
        + '</div>'
        + (_bulkMode ? '' : '<button onclick="mediaLibEdit(\'' + _esc(it.id) + '\')" style="background:#374151;color:#9ca3af;border:none;padding:3px 8px;border-radius:3px;font-size:10px;cursor:pointer;">Edit</button>')
        + (_bulkMode ? '' : '<button onclick="mediaLibDelete(\'' + _esc(it.id) + '\')" style="background:#7f1d1d;color:#fca5a5;border:none;padding:3px 8px;border-radius:3px;font-size:10px;cursor:pointer;">Delete</button>')
        + '</div>';
    }).join('');
  }

  window.mediaLibAddYouTube = async function() {
    var typeEl = document.getElementById('mlYTType');
    var urlEl = document.getElementById('mlYTUrl');
    var lblEl = document.getElementById('mlYTLabel');
    if (!typeEl || !urlEl) return;
    var ytType = typeEl.value;
    var raw = urlEl.value;
    var label = lblEl ? lblEl.value.trim() : '';
    var id = _ytId(raw, ytType);
    if (!id) return _libFlash('Could not parse a YouTube ' + ytType + ' from that input.', 'error');
    try {
      _libFlash('Adding…', 'info');
      await window.FIDS_MEDIA.addYouTube(ytType, id, label);
      // Refresh from server (cache was updated by save)
      _libCache = window.FIDS_MEDIA.getLibrary();
      _renderLibrary();
      urlEl.value = ''; if (lblEl) lblEl.value = '';
      _libFlash('Added to library.', 'success');
    } catch (e) {
      _libFlash('Failed: ' + e.message, 'error');
    }
  };

  window.mediaLibUpload = async function() {
    var fileEl = document.getElementById('mlUploadFile');
    var lblEl = document.getElementById('mlUploadLabel');
    var prog = document.getElementById('mlUploadProgress');
    if (!fileEl || !fileEl.files || !fileEl.files[0]) {
      return _libFlash('Pick a file first.', 'error');
    }
    var file = fileEl.files[0];
    var label = lblEl ? lblEl.value.trim() : '';
    if (prog) { prog.style.display = ''; prog.textContent = 'Uploading ' + file.name + ' (' + _bytesH(file.size) + ')…'; }
    try {
      await window.FIDS_MEDIA.uploadFile(file, label);
      _libCache = window.FIDS_MEDIA.getLibrary();
      _renderLibrary();
      fileEl.value = ''; if (lblEl) lblEl.value = '';
      if (prog) prog.style.display = 'none';
      _libFlash('Uploaded.', 'success');
    } catch (e) {
      if (prog) prog.style.display = 'none';
      _libFlash('Upload failed: ' + e.message, 'error');
    }
  };

  // ── Vecteezy stock search — worker-proxied (/api/vecteezy/*), admin-only.
  // Results render as a card list under the search box; "Add" asks the worker
  // to download the file into R2 and append it to the library. Thumbnail URLs
  // come fresh from each search and are never persisted (Vecteezy requires
  // that), which is why import copies the file instead of hotlinking.
  var _vzResults = [];
  var _vzPage = 1;
  var _vzLastQuery = null;

  function _vzStatus(msg, isError) {
    var el = document.getElementById('mlVzStatus');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.color = isError ? '#fca5a5' : '#93c5fd';
    el.textContent = msg;
  }

  function _vzRenderResults(total) {
    var box = document.getElementById('mlVzResults');
    if (!box) return;
    box.style.display = '';
    if (!_vzResults.length) {
      box.innerHTML = '<div style="font-size:12px;color:#6b7280;font-style:italic;padding:12px;text-align:center;">No results.</div>';
      return;
    }
    var html = _vzResults.map(function(r, i) {
      var thumb = r.thumbnailUrl
        ? '<img src="' + _esc(r.thumbnailUrl) + '" loading="lazy" style="width:72px;height:48px;object-fit:cover;border-radius:3px;background:#374151;flex-shrink:0;" onerror="this.style.opacity=0.3">'
        : '<div style="width:72px;height:48px;background:#374151;border-radius:3px;flex-shrink:0;"></div>';
      var dims = r.dimensions && r.dimensions.width ? r.dimensions.width + '×' + r.dimensions.height : '';
      return '<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;background:#1f2937;border-radius:4px;margin-bottom:4px;">'
        + thumb
        + '<div style="flex:1;min-width:0;">'
        + '<div style="font-size:12px;color:#e5e7eb;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(r.title || ('Vecteezy #' + r.id)) + '</div>'
        + '<div style="font-size:10px;color:#6b7280;">' + _esc(r.contentType || '') + (dims ? ' · ' + dims : '') + ' · #' + _esc(String(r.id)) + '</div>'
        + '</div>'
        + '<button id="mlVzAdd' + i + '" onclick="mediaLibVecteezyImport(' + i + ')" style="background:#3b82f6;color:#fff;border:none;padding:4px 10px;border-radius:3px;font-size:10px;cursor:pointer;flex-shrink:0;">Add</button>'
        + '</div>';
    }).join('');
    if (typeof total === 'number' && _vzResults.length < Math.min(total, 200)) {
      html += '<button onclick="mediaLibVecteezySearch(true)" style="display:block;width:100%;background:#27272a;color:#9ca3af;border:1px solid #374151;padding:6px;border-radius:4px;font-size:11px;cursor:pointer;margin-top:2px;">Load more (' + _vzResults.length + ' of ' + total + ')</button>';
    }
    box.innerHTML = html;
  }

  window.mediaLibVecteezySearch = async function(loadMore) {
    var termEl = document.getElementById('mlVzTerm');
    var typeEl = document.getElementById('mlVzType');
    var term = termEl ? termEl.value.trim() : '';
    var contentType = typeEl ? typeEl.value : 'video';
    if (loadMore && _vzLastQuery) {
      term = _vzLastQuery.term;
      contentType = _vzLastQuery.contentType;
      _vzPage++;
    } else if (!term) {
      return _vzStatus('Type a search term first.', true);
    } else {
      _vzPage = 1;
      _vzResults = [];
      _vzLastQuery = { term: term, contentType: contentType };
    }
    _vzStatus('Searching…');
    try {
      var json = await window.FIDS_MEDIA.vecteezySearch({
        term: term, contentType: contentType, page: _vzPage, perPage: 20
      });
      _vzResults = _vzResults.concat(json.resources || []);
      _vzRenderResults(json.totalResources);
      _vzStatus(json.totalResources ? json.totalResources + ' result' + (json.totalResources === 1 ? '' : 's') + ' on Vecteezy.' : '');
    } catch (e) {
      if (!loadMore) { _vzResults = []; _vzRenderResults(); }
      _vzStatus('Search failed: ' + e.message, true);
    }
  };

  window.mediaLibVecteezyImport = async function(idx) {
    var r = _vzResults[idx];
    if (!r) return;
    var btn = document.getElementById('mlVzAdd' + idx);
    if (btn) { btn.disabled = true; btn.textContent = 'Adding…'; btn.style.background = '#374151'; }
    _vzStatus('Downloading "' + (r.title || ('#' + r.id)) + '" into the library — videos can take a moment…');
    try {
      await window.FIDS_MEDIA.vecteezyImport(r.id, r.title || '', 'ads', r.contentType === 'video' ? 'video' : '');
      _libCache = window.FIDS_MEDIA.getLibrary();
      _renderLibrary();
      if (btn) { btn.textContent = 'Added ✓'; btn.style.background = '#166534'; btn.style.color = '#bbf7d0'; }
      _vzStatus('');
      _libFlash('Imported from Vecteezy.', 'success');
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Add'; btn.style.background = '#3b82f6'; btn.style.color = '#fff'; }
      _vzStatus('Import failed: ' + e.message, true);
    }
  };

  // Open an edit modal for a library item — set label, loop (videos),
  // or display duration (images). Renders into the picker modal area
  // since we already have one. Reuses _libCache for lookup.
  window.mediaLibEdit = function(itemId) {
    var lib = (_libCache && _libCache.items) || [];
    var it = lib.find(function(x) { return x.id === itemId; });
    if (!it) return _libFlash('Item not found', 'error');
    var modal = _fidsDetachModal(document.getElementById('mlPickerModal'));
    var title = document.getElementById('mlPickerTitle');
    var listEl = document.getElementById('mlPickerList');
    if (!modal || !listEl) return;
    title.textContent = 'Edit: ' + (it.label || '(no label)');
    var pb = it.playback || {};
    var html = '<div style="font-size:12px;color:#9ca3af;margin-bottom:10px;">' + (it.type === 'video' ? 'Video settings' : 'Image settings') + '</div>';
    html += '<label style="display:block;margin-bottom:10px;">'
         + '<div style="font-size:11px;color:#9ca3af;margin-bottom:4px;">Label</div>'
         + '<input id="mlEditLabel" type="text" value="' + _esc(it.label || '') + '" style="background:#27272a;color:#fff;border:1px solid #52525b;padding:5px 8px;border-radius:4px;font-size:12px;width:100%;">'
         + '</label>';
    // v218.99.14 — category selector
    var currentCat = it.category || 'ads';
    html += '<label style="display:block;margin-bottom:10px;">'
         + '<div style="font-size:11px;color:#9ca3af;margin-bottom:4px;">Category</div>'
         + '<select id="mlEditCategory" style="background:#27272a;color:#fff;border:1px solid #52525b;padding:5px 8px;border-radius:4px;font-size:12px;width:100%;">'
         +   '<option value="ads"' + (currentCat === 'ads' ? ' selected' : '') + '>Ads &amp; Slides</option>'
         +   '<option value="airport-logo"' + (currentCat === 'airport-logo' ? ' selected' : '') + '>Airport Logo</option>'
         +   '<option value="airline-logo"' + (currentCat === 'airline-logo' ? ' selected' : '') + '>Airline Logo</option>'
         +   '<option value="background"' + (currentCat === 'background' ? ' selected' : '') + '>Background</option>'
         + '</select>'
         + '<div style="font-size:10px;color:#6b7280;margin-top:3px;">Category determines which picker this item shows up in.</div>'
         + '</label>';
    if (it.type === 'video') {
      // v24225 — a video or a whole playlist loops on the gate screens unless
      // this is unticked; unticked, it plays once and the screen moves on.
      var isPlaylist = (it.source === 'youtube' && it.ytType === 'playlist');
      html += '<label style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">'
           + '<input id="mlEditLoop" type="checkbox"' + (pb.loop !== false ? ' checked' : '') + '>'
           + '<span style="font-size:12px;color:#e5e7eb;">' + (isPlaylist ? 'Loop the playlist (start it again after its last video)' : 'Loop video (replay from beginning when it ends)') + '</span>'
           + '</label>';
    } else {
      // Image — offer duration choices (v24225: unset is the usual 22 s, and so
      // is 'indefinite', the old menu choice to stay until the next flight,
      // still on saved ads)
      var dur = pb.duration || '';
      if (dur === 'indefinite') dur = '';
      dur = String(dur);
      // a time set on the settings page (any 3 to 600 s) is shown as it is,
      // so saving here never puts it back to the usual by accident
      var durOther = (dur && ['5s', '10s', '15s', '30s', '60s', '600s'].indexOf(dur) === -1)
        ? '<option value="' + _esc(dur) + '" selected>' + _esc(dur.replace(/s$/, '')) + ' seconds</option>' : '';
      html += '<label style="display:block;margin-bottom:10px;">'
           + '<div style="font-size:11px;color:#9ca3af;margin-bottom:4px;">Display duration</div>'
           + '<select id="mlEditDuration" style="background:#27272a;color:#fff;border:1px solid #52525b;padding:5px 8px;border-radius:4px;font-size:12px;width:100%;">'
           + '<option value=""' + (!dur ? ' selected' : '') + '>Usual (22 seconds)</option>'
           + '<option value="5s"' + (dur === '5s' ? ' selected' : '') + '>5 seconds</option>'
           + '<option value="10s"' + (dur === '10s' ? ' selected' : '') + '>10 seconds</option>'
           + '<option value="15s"' + (dur === '15s' ? ' selected' : '') + '>15 seconds</option>'
           + '<option value="30s"' + (dur === '30s' ? ' selected' : '') + '>30 seconds</option>'
           + '<option value="60s"' + (dur === '60s' ? ' selected' : '') + '>1 minute</option>'
           + '<option value="600s"' + (dur === '600s' ? ' selected' : '') + '>10 minutes (the longest)</option>'
           + durOther
           + '</select>'
           + '</label>';
    }
    listEl.innerHTML = html;
    // Override the modal buttons for edit mode
    var footer = modal.querySelector('div[style*="margin-top:12px"]');
    if (footer) {
      footer.innerHTML = '<button onclick="mediaLibEditSave(\'' + _esc(itemId) + '\')" class="sm-btn sm-btn-primary sm-btn-sm" style="flex:1;">Save</button>'
        + '<button onclick="mediaPickerClose()" class="sm-btn sm-btn-secondary sm-btn-sm">Cancel</button>';
    }
    modal.style.display = 'flex';
  };

  window.mediaLibEditSave = async function(itemId) {
    var lib = (_libCache && _libCache.items) || [];
    var it = lib.find(function(x) { return x.id === itemId; });
    if (!it) return _libFlash('Item not found', 'error');
    var labelEl = document.getElementById('mlEditLabel');
    var catEl = document.getElementById('mlEditCategory');
    var loopEl = document.getElementById('mlEditLoop');
    var durEl = document.getElementById('mlEditDuration');
    var patch = {};
    if (labelEl) patch.label = labelEl.value;
    if (catEl) patch.category = catEl.value;
    patch.playback = {};
    if (loopEl) patch.playback.loop = loopEl.checked;
    if (durEl) patch.playback.duration = durEl.value;
    try {
      var saved = await window.FIDS_MEDIA.updateItem(itemId, patch);
      // v218.99.18 — verify the worker actually applied the category. Old
      // workers return 200 OK but silently drop unknown fields.
      if (patch.category && saved && saved.category !== patch.category) {
        // v24252 — said in plain words: staff cannot run a programmer command
        _libFlash('The name is saved, but the category is not: the server did not take it. Reload this page and try once more. If it still does not save, leave the category as it is and tell the person who looks after the boards.', 'error');
        // still close the modal and refresh so they see the partial state
      } else {
        _libFlash('Saved.', 'success');
      }
      _libCache = window.FIDS_MEDIA.getLibrary();
      _renderLibrary();
      mediaPickerClose();   // which puts back the Add Selected footer (v24232)
    } catch (e) {
      _libFlash('Save failed: ' + e.message, 'error');
    }
  };

  window.mediaLibDelete = async function(itemId) {
    if (!confirm('Delete this item? It will also be removed from any airline assignments.')) return;
    try {
      await window.FIDS_MEDIA.deleteItem(itemId);
      _libCache = window.FIDS_MEDIA.getLibrary();
      // Reload assignments since the worker stripped references
      var assigns = await window.FIDS_MEDIA.loadAssignments(true);
      _assignWorking = JSON.parse(JSON.stringify(assigns || { airlines: {} }));
      _renderLibrary();
      if (_currentAirline) _renderAssignEditor();
      _libFlash('Deleted.', 'success');
    } catch (e) {
      _libFlash('Delete failed: ' + e.message, 'error');
    }
  };

  // ─── BULK RECATEGORIZE (v218.99.17) ───────────────────────────────────
  // Migration helper: when uploads happen before the worker is redeployed
  // with category support, items get saved without a category. This tool
  // lets you batch-fix that by selecting items and moving them to the
  // right category in one shot.

  function _bulkUpdateCount() {
    var n = Object.keys(_bulkSelected).filter(function(k) { return _bulkSelected[k]; }).length;
    var el = document.getElementById('mlBulkCount');
    if (el) el.textContent = n;
  }

  function _bulkFlash(msg, kind) {
    var el = document.getElementById('mlBulkFlash');
    if (!el) return;
    var colors = { info: '#9ca3af', success: '#6ee7b7', error: '#fca5a5' };
    el.style.color = colors[kind] || colors.info;
    el.textContent = msg || '';
  }

  window.mediaLibBulkToggle = function() {
    _bulkMode = !_bulkMode;
    _bulkSelected = {};
    var panel = document.getElementById('mlBulkPanel');
    var btn = document.getElementById('mlBulkRecatBtn');
    if (panel) panel.style.display = _bulkMode ? '' : 'none';
    if (btn) {
      btn.style.background = _bulkMode ? '#3b82f6' : '#27272a';
      btn.style.color = _bulkMode ? '#fff' : '#9ca3af';
    }
    _bulkUpdateCount();
    _bulkFlash('', '');
    _renderLibrary();
  };

  window.mediaLibBulkSelect = function(itemId, checked) {
    if (checked) _bulkSelected[itemId] = true;
    else delete _bulkSelected[itemId];
    _bulkUpdateCount();
  };

  window.mediaLibBulkSelectAll = function(select) {
    if (!select) {
      _bulkSelected = {};
    } else {
      // Select all VISIBLE items (i.e., matching the current filter)
      var items = (_libCache && _libCache.items) || [];
      items.filter(function(it) {
        if (_libFilter === 'all') return true;
        return it.type === _libFilter;
      }).forEach(function(it) { _bulkSelected[it.id] = true; });
    }
    _bulkUpdateCount();
    _renderLibrary();
  };

  window.mediaLibBulkApply = async function() {
    var catEl = document.getElementById('mlBulkCategory');
    if (!catEl) return;
    var target = catEl.value;
    var ids = Object.keys(_bulkSelected).filter(function(k) { return _bulkSelected[k]; });
    if (!ids.length) return _bulkFlash('Nothing selected.', 'error');
    if (!confirm('Move ' + ids.length + ' item' + (ids.length === 1 ? '' : 's') + ' to "' + target + '"?')) return;

    // ─── Probe worker on first item ───
    // The OLD worker (pre-categorize support) returns 200 OK on PATCH but
    // silently ignores unknown fields. We detect that by comparing the
    // returned item's category against the requested target.
    _bulkFlash('Verifying worker support…', 'info');
    var firstItem;
    try {
      firstItem = await window.FIDS_MEDIA.updateItem(ids[0], { category: target });
    } catch (e) {
      _bulkFlash('Network error: ' + e.message, 'error');
      return;
    }
    if (!firstItem || firstItem.category !== target) {
      // v24252 — said in plain words: staff cannot run a programmer command
      _bulkFlash('Nothing was moved: the server did not take the new category. Reload this page and try once more. If it still does not move, tell the person who looks after the boards.', 'error');
      return;
    }

    // Worker supports category — process the rest
    var ok = 1, failed = 0;
    for (var i = 1; i < ids.length; i++) {
      try {
        var r = await window.FIDS_MEDIA.updateItem(ids[i], { category: target });
        if (r && r.category === target) ok++;
        else failed++;
      } catch (e) {
        failed++;
        console.warn('[bulk recategorize] failed for', ids[i], e.message);
      }
      _bulkFlash('Applying… ' + (i + 1) + '/' + ids.length, 'info');
    }
    _libCache = window.FIDS_MEDIA.getLibrary();
    _bulkSelected = {};
    _bulkUpdateCount();
    _renderLibrary();
    if (failed) {
      _bulkFlash('Done. ' + ok + ' updated, ' + failed + ' failed.', 'error');
    } else {
      _bulkFlash('✓ Moved ' + ok + ' item' + (ok === 1 ? '' : 's') + '.', 'success');
    }
  };

  function _libFlash(msg, kind) { _flashEl('mlLibFlash', msg, kind); }
  function _assignFlash(msg, kind) { _flashEl('mlAssignFlash', msg, kind); }
  function _flashEl(id, msg, kind) {
    var el = document.getElementById(id);
    if (!el) return;
    el.style.display = '';
    el.textContent = msg;
    var bg = '#1f2937', fg = '#9ca3af';
    if (kind === 'success') { bg = '#064e3b'; fg = '#6ee7b7'; }
    if (kind === 'error') { bg = '#7f1d1d'; fg = '#fca5a5'; }
    if (kind === 'info') { bg = '#1e3a8a'; fg = '#93c5fd'; }
    el.style.background = bg;
    el.style.color = fg;
    if (kind === 'success' || kind === 'info') {
      setTimeout(function() { if (el) el.style.display = 'none'; }, 4000);
    }
  }

  // ── ASSIGNMENTS ──
  document.addEventListener('change', function(e) {
    if (e.target && e.target.id === 'mlAssignAirline') {
      var wrap = document.getElementById('mlAssignCustomWrap');
      if (e.target.value === 'CUSTOM') {
        if (wrap) wrap.style.display = '';
        _hideAssignEditor();
      } else {
        if (wrap) wrap.style.display = 'none';
        if (e.target.value) _selectAirline(e.target.value);
        else _hideAssignEditor();
      }
    }
    if (e.target && e.target.id === 'mlAssignCustom') {
      var v = String(e.target.value || '').trim().toUpperCase();
      if (v.length >= 2 && v.length <= 3) _selectAirline(v);
    }
  });

  function _hideAssignEditor() {
    var ed = document.getElementById('mlAssignEditor');
    if (ed) ed.style.display = 'none';
  }

  function _selectAirline(code) {
    var c = String(code || '').toUpperCase().trim();
    if (!c) return;
    // picked before the saved lists have loaded: start from an empty set
    // rather than failing (the lists load when Media opens)
    if (!_assignWorking) _assignWorking = { airlines: {} };
    if (!_assignWorking.airlines) _assignWorking.airlines = {};
    _currentAirline = c;
    if (!_assignWorking.airlines[c]) {
      _assignWorking.airlines[c] = {
        videos: { mode: 'rotate', itemIds: [], primaryId: null },
        images: { mode: 'rotate', itemIds: [], primaryId: null }
      };
    }
    // Backfill missing slots if airline existed but had no videos/images key
    if (!_assignWorking.airlines[c].videos) _assignWorking.airlines[c].videos = { mode: 'rotate', itemIds: [], primaryId: null };
    if (!_assignWorking.airlines[c].images) _assignWorking.airlines[c].images = { mode: 'rotate', itemIds: [], primaryId: null };
    var ed = document.getElementById('mlAssignEditor');
    if (ed) ed.style.display = '';
    _renderAssignEditor();
  }

  function _renderAssignEditor() {
    if (!_currentAirline) return;
    var entry = _assignWorking.airlines[_currentAirline];
    _renderModePills('videos', entry.videos.mode);
    _renderModePills('images', entry.images.mode);
    _renderAssignList('videos');
    _renderAssignList('images');
  }

  function _renderModePills(slot, mode) {
    var prefix = slot === 'videos' ? 'mlVidMode' : 'mlImgMode';
    var rotateBtn = document.getElementById(prefix + 'Rotate');
    var singleBtn = document.getElementById(prefix + 'Single');
    var hint = document.getElementById(prefix + 'Hint');
    if (rotateBtn && singleBtn) {
      if (mode === 'single') {
        rotateBtn.style.background = '#27272a'; rotateBtn.style.color = '#9ca3af';
        singleBtn.style.background = '#3b82f6'; singleBtn.style.color = '#fff';
        if (hint) hint.textContent = '— plays only the starred (★) item, or the first when none is starred';
      } else {
        rotateBtn.style.background = '#3b82f6'; rotateBtn.style.color = '#fff';
        singleBtn.style.background = '#27272a'; singleBtn.style.color = '#9ca3af';
        if (hint) hint.textContent = '— each takes its turn, from the starred (★) one';
      }
    }
  }

  function _renderAssignList(slot) {
    var listId = slot === 'videos' ? 'mlAssignVideoList' : 'mlAssignImageList';
    var list = document.getElementById(listId);
    if (!list || !_currentAirline) return;
    var entry = _assignWorking.airlines[_currentAirline][slot];
    var ids = entry.itemIds || [];
    if (ids.length === 0) {
      list.innerHTML = '<div style="font-size:11px;color:#6b7280;font-style:italic;padding:10px;text-align:center;">No items assigned. Click "Pick from Library" below.</div>';
      return;
    }
    var lib = (_libCache && _libCache.items) || [];
    list.innerHTML = ids.map(function(id, i) {
      var it = lib.find(function(x) { return x.id === id; });
      var thumb, label, meta;
      if (!it) {
        thumb = '<div style="width:36px;height:24px;background:#374151;border-radius:3px;"></div>';
        label = '(missing item ' + id.slice(0,8) + '…)';
        meta = '';
      } else {
        if (it.type === 'image') {
          thumb = '<img src="' + _esc(it.url || '') + '" style="width:36px;height:24px;object-fit:contain;border-radius:3px;background:#374151;" onerror="this.style.opacity=0.3">';
        } else {
          var lbl = it.source === 'youtube' ? (it.ytType === 'playlist' ? 'PL' : 'YT') : 'VID';
          var bg = it.source === 'youtube' ? (it.ytType === 'playlist' ? '#dc2626' : '#ef4444') : '#3b82f6';
          thumb = '<div style="width:36px;height:24px;background:'+bg+';color:#fff;display:flex;align-items:center;justify-content:center;border-radius:3px;font-size:9px;font-weight:700;">'+lbl+'</div>';
        }
        label = it.label || '(no label)';
        meta = it.source === 'youtube' ? (it.ytType === 'playlist' ? 'Playlist' : 'Video') : (it.type === 'video' ? 'Video upload' : 'Image upload');
      }
      var primaryStar = (entry.primaryId === id) ? '<span style="color:#fbbf24;font-size:11px;margin-right:4px;" title="Primary (single mode default)">★</span>' : '';
      return '<div style="display:flex;align-items:center;gap:6px;padding:5px 6px;background:#1f2937;border-radius:4px;margin-bottom:3px;">'
        + thumb
        + '<div style="flex:1;min-width:0;">'
        + primaryStar
        + '<span style="font-size:11px;color:#e5e7eb;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;max-width:200px;vertical-align:middle;">' + _esc(label) + '</span>'
        + '<div style="font-size:9px;color:#6b7280;">' + _esc(meta) + '</div>'
        + '</div>'
        + (i > 0 ? '<button onclick="mediaAssignMove(\''+slot+'\','+i+',-1)" style="background:#374151;color:#9ca3af;border:none;padding:2px 6px;border-radius:3px;font-size:11px;cursor:pointer;">↑</button>' : '')
        + (i < ids.length - 1 ? '<button onclick="mediaAssignMove(\''+slot+'\','+i+',1)" style="background:#374151;color:#9ca3af;border:none;padding:2px 6px;border-radius:3px;font-size:11px;cursor:pointer;">↓</button>' : '')
        + (entry.primaryId !== id ? '<button onclick="mediaAssignSetPrimary(\''+slot+'\',\''+_esc(id)+'\')" style="background:#374151;color:#fbbf24;border:none;padding:2px 6px;border-radius:3px;font-size:10px;cursor:pointer;" title="Mark as primary">★</button>' : '')
        + '<button onclick="mediaAssignRemove(\''+slot+'\','+i+')" style="background:#7f1d1d;color:#fca5a5;border:none;padding:2px 6px;border-radius:3px;font-size:10px;cursor:pointer;">×</button>'
        + '</div>';
    }).join('');
  }

  window.mediaAssignSetMode = function(slot, mode) {
    if (!_currentAirline) return;
    _assignWorking.airlines[_currentAirline][slot].mode = mode;
    _assignTouched();
    _renderModePills(slot, mode);
  };

  window.mediaAssignMove = function(slot, idx, delta) {
    if (!_currentAirline) return;
    var ids = _assignWorking.airlines[_currentAirline][slot].itemIds;
    var ni = idx + delta;
    if (ni < 0 || ni >= ids.length) return;
    var tmp = ids[idx]; ids[idx] = ids[ni]; ids[ni] = tmp;
    _assignTouched();
    _renderAssignList(slot);
  };

  window.mediaAssignRemove = function(slot, idx) {
    if (!_currentAirline) return;
    var entry = _assignWorking.airlines[_currentAirline][slot];
    var removedId = entry.itemIds[idx];
    entry.itemIds.splice(idx, 1);
    _assignTouched();
    if (entry.primaryId === removedId) entry.primaryId = entry.itemIds[0] || null;
    _renderAssignList(slot);
  };

  window.mediaAssignSetPrimary = function(slot, itemId) {
    if (!_currentAirline) return;
    _assignWorking.airlines[_currentAirline][slot].primaryId = itemId;
    _assignTouched();
    _renderAssignList(slot);
  };

  // ── PICKER MODAL ──
  window.mediaAssignPickItem = function(slot) {
    if (!_currentAirline) return;
    _pickerSlot = slot;
    _pickerSelected = {};
    var titleEl = document.getElementById('mlPickerTitle');
    if (titleEl) titleEl.textContent = 'Pick ' + (slot === 'videos' ? 'videos' : 'images') + ' for ' + _currentAirline;
    _renderPicker();
    var modal = _fidsDetachModal(document.getElementById('mlPickerModal'));
    // v24252 — the library editor borrows this window and puts its own Save
    // in the footer. Opened for a pick, the window always has Add Selected,
    // whichever way the editor was left (every close puts it back as well)
    _pickerAddSelectedFooter(modal);
    _pickerClearFlash();
    if (modal) modal.style.display = 'flex';
  };

  function _renderPicker() {
    var list = document.getElementById('mlPickerList');
    if (!list) return;
    var items = (_libCache && _libCache.items) || [];
    var matchType = _pickerSlot === 'videos' ? 'video' : 'image';
    var filtered = items.filter(function(it) { return it.type === matchType; });
    var alreadyAssigned = _currentAirline ? (_assignWorking.airlines[_currentAirline][_pickerSlot].itemIds || []) : [];
    if (filtered.length === 0) {
      list.innerHTML = '<div style="font-size:12px;color:#6b7280;font-style:italic;padding:14px;text-align:center;">No '+matchType+' items in library yet. Add some under the Library tab first.</div>';
      return;
    }
    list.innerHTML = filtered.map(function(it) {
      var isAssigned = alreadyAssigned.indexOf(it.id) !== -1;
      var thumb;
      if (it.type === 'image') {
        thumb = '<img src="' + _esc(it.url || '') + '" style="width:54px;height:36px;object-fit:contain;border-radius:4px;flex:0 0 auto;background:var(--console-surface);" onerror="this.style.opacity=0.3">';
      } else {
        var lbl = it.source === 'youtube' ? (it.ytType === 'playlist' ? 'PL' : 'YT') : 'VID';
        var bg = it.source === 'youtube' ? (it.ytType === 'playlist' ? '#dc2626' : '#ef4444') : '#3b82f6';
        thumb = '<div style="width:54px;height:36px;background:'+bg+';color:#fff;display:flex;align-items:center;justify-content:center;border-radius:4px;font-size:12px;font-weight:700;flex:0 0 auto;">'+lbl+'</div>';
      }
      var label = it.label || '(no label)';
 // v23478 — The row was
      // 12px of #e5e7eb on a hardcoded #1f2937, inside a hardcoded #18181b card
      // that never followed the console theme. Tokens now, so the picker is light
      // when the console is light, and a size you can actually read a filename at.
      return '<label style="display:flex;align-items:center;gap:10px;padding:9px 10px;background:'+(isAssigned?'var(--console-accent-bg)':'var(--console-surface-hi)')+';border:1px solid var(--console-border);border-radius:6px;margin-bottom:5px;cursor:'+(isAssigned?'default':'pointer')+';opacity:'+(isAssigned?'0.6':'1')+';">'
        + '<input type="checkbox"' + (isAssigned ? ' checked disabled' : (' onchange="mediaPickerToggle(\''+_esc(it.id)+'\', this.checked)"')) + ' style="margin:0;width:16px;height:16px;flex:0 0 auto;">'
        + thumb
        + '<span style="flex:1;font-size:13.5px;font-weight:500;color:var(--console-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(label) + (isAssigned ? ' <em style="color:var(--console-text-3);font-weight:400;">(already added)</em>' : '') + '</span>'
        + '</label>';
    }).join('');
  }

  window.mediaPickerToggle = function(itemId, checked) {
    if (checked) _pickerSelected[itemId] = true;
    else delete _pickerSelected[itemId];
  };

  // v23752 — ADD SELECTED MUST NEVER DISCARD THE SELECTION IN SILENCE.
  //
  // Reported as the picker throwing the operator out the moment Add Selected
  // was pressed, with nothing assigned and no message. This function was the
  // reason it was undiagnosable: if either piece of picker state had gone
  // missing it called mediaPickerClose() and returned — closing the dialog,
  // dropping every tick, and saying nothing. From the outside that is
  // indistinguishable from a crash, a logout, or a misclick, which is why it
  // was first reported as an auth problem.
  //
  // Two changes. It now RECOVERS rather than surrendering: the airline is
  // re-read from the visible <select> and its entry rebuilt if the working copy
  // lost it (_onMediaTabOpen replaces _assignWorking wholesale and nulls
  // _currentAirline, so anything that re-enters the Media tab while the picker
  // is open strands it exactly this way). And when it genuinely cannot
  // proceed, it says so and LEAVES THE DIALOG OPEN with the ticks intact,
  // rather than throwing the work away.
  window.mediaPickerConfirm = function() {
    try {
      var slot = _pickerSlot;
      if (!slot) {
        return _pickerFlash('Pick images or videos first, then press Add Selected.');
      }
      // Recover the airline from the control that is actually on screen.
      var code = _currentAirline;
      if (!code) {
        var sel = document.getElementById('mlAssignAirline');
        code = sel && sel.value ? String(sel.value).toUpperCase().trim() : '';
      }
      if (!code) {
        return _pickerFlash('No airline is selected. Close this, choose an airline, then try again.');
      }
      // Rebuild the working entry if it went missing, so a reloaded
      // assignments doc cannot strand a selection that is already made.
      if (!_assignWorking) _assignWorking = { airlines: {} };
      if (!_assignWorking.airlines) _assignWorking.airlines = {};
      if (!_assignWorking.airlines[code]) {
        _assignWorking.airlines[code] = {
          videos: { mode: 'rotate', itemIds: [], primaryId: null },
          images: { mode: 'rotate', itemIds: [], primaryId: null }
        };
      }
      if (!_assignWorking.airlines[code][slot]) {
        _assignWorking.airlines[code][slot] = { mode: 'rotate', itemIds: [], primaryId: null };
      }
      _currentAirline = code;

      var entry = _assignWorking.airlines[code][slot];
      if (!Array.isArray(entry.itemIds)) entry.itemIds = [];
      var added = 0;
      Object.keys(_pickerSelected).forEach(function(id) {
        if (entry.itemIds.indexOf(id) === -1) { entry.itemIds.push(id); added++; }
      });
      if (!added) {
        return _pickerFlash('Nothing new was ticked — those items are already assigned.');
      }
      if (!entry.primaryId && entry.itemIds.length) entry.primaryId = entry.itemIds[0];
      _assignTouched();
      _renderAssignList(slot);
      mediaPickerClose();
      _assignFlash('Added ' + added + ' item' + (added === 1 ? '' : 's') +
        ' to ' + code + '. Press Save Assignments to keep it.', 'success');
    } catch (e) {
      // Anything unforeseen is now readable instead of being a dialog that
      // vanishes. The selection stays ticked so nothing has to be redone.
      _pickerFlash('Could not add: ' + (e && e.message ? e.message : String(e)));
      try { console.error('[media assign] Add Selected failed', e); } catch (e2) {}
    }
  };

  // The picker had no way to say anything. Without one, every failure above
  // could only be expressed by closing the dialog.
  function _pickerFlash(msg) {
    var el = document.getElementById('mlPickerFlash');
    if (!el) {
      // The modal's markup is replaced wholesale by the library editor, so the
      // flash element can genuinely be absent. Rebuild it rather than going
      // silent — going silent is the defect this whole change exists to fix.
      var host = document.getElementById('mlPickerModal');
      var anchor = host && (host.querySelector('#mlPickerFooter')
        || host.querySelector('div[style*="margin-top:12px"]'));
      if (!anchor || !anchor.parentNode) {
        try { console.warn('[media assign] ' + msg); } catch (e) {}
        try { alert(msg); } catch (e) {}   // last resort: never lose the reason
        return;
      }
      el = document.createElement('div');
      el.id = 'mlPickerFlash';
      el.style.cssText = 'margin-top:10px;padding:8px 10px;border-radius:4px;'
        + 'font-size:12px;background:#7f1d1d;color:#fca5a5;';
      anchor.parentNode.insertBefore(el, anchor);
    }
    el.style.display = '';
    el.textContent = msg;
  }

  window.mediaPickerClose = function() {
    var modal = document.getElementById('mlPickerModal');
    if (modal) modal.style.display = 'none';
    // v24232 — the library editor borrows this window and puts Save in its
    // footer. Closed any way but Save (Cancel, the x, Esc), the next pick
    // opened with Save and no Add Selected. Every close puts it back.
    _pickerAddSelectedFooter(modal);
    _pickerClearFlash();
    _pickerSlot = null;
    _pickerSelected = {};
  };

  // The footer of the pick window: Add Selected and Cancel (menu.html has the
  // same two). The library editor (mediaLibEdit) swaps in Save and Cancel.
  function _pickerAddSelectedFooter(modal) {
    var footer = modal && modal.querySelector
      && (modal.querySelector('#mlPickerFooter') || modal.querySelector('div[style*="margin-top:12px"]'));
    if (footer) {
      footer.innerHTML = '<button onclick="mediaPickerConfirm()" class="sm-btn sm-btn-primary sm-btn-sm" style="flex:1;">Add Selected</button>'
        + '<button onclick="mediaPickerClose()" class="sm-btn sm-btn-secondary sm-btn-sm">Cancel</button>';
    }
  }

  function _pickerClearFlash() {
    var el = document.getElementById('mlPickerFlash');
    if (el) { el.style.display = 'none'; el.textContent = ''; }
  }

  window.mediaAssignSave = async function() {
    if (!_assignWorking) return _assignFlash('Nothing to save.', 'error');
    try {
      _assignFlash('Saving…', 'info');
      await window.FIDS_MEDIA.saveAssignments(_assignWorking);
      _assignDirty = false;
      _assignFlash('Saved. The gate screens take the change within about 5 minutes.', 'success');
    } catch (e) {
      _assignFlash('Save failed: ' + e.message, 'error');
    }
  };
})();



// ════════════════════════════════════════════════════════════════════════════
// MEDIA PICKER (v218.99.14) — Universal "Pick from Library" widget
//
// One reusable picker that any tab can call to choose an image/video from the
// Media Library. Replaces the scattered upload dropzones throughout the app.
//
// Usage:
//   FIDS_MEDIA_PICKER.open({
//     category: 'airport-logo',           // filter library to this category
//     type: 'image',                      // 'image' | 'video' | 'any'
//     title: 'Pick airport logo',
//     onPick: function(item) { ... },     // called with the chosen item
//     allowUpload: true                   // shows the inline upload form
//   });
//
// Items returned have shape: { id, type, category, url, label, source, ... }
// ════════════════════════════════════════════════════════════════════════════
window.FIDS_MEDIA_PICKER = (function() {
  var CAT_LABELS = {
    'ads':           'Ads & Slides',
    'airport-logo':  'Airport Logos',
    'airline-logo':  'Airline Logos',
    'background':    'Backgrounds'
  };

  var _state = { open: false, onPick: null, options: null };

  // v24252 — what a library item says (its label, a stock search title, its
  // address) goes into the grid as text, never as markup
  function _fmpEsc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // v24252 — only an Admin may add a file to the library (the worker answers
  // anyone else 403, handleUploadLibraryItem), so only an Admin sees the
  // upload strip; anyone else is told who can upload
  function _fmpMayUpload() {
    try { return typeof _menuIsAdmin === 'function' && _menuIsAdmin() === true; } catch (e) { return false; }
  }
  var FMP_ADMIN_ONLY = 'Only an Admin can add a new file to the library. Pick one that is here, or ask an Admin to upload it.';

  function _ensureModal() {
    var existing = document.getElementById('fmpModal');
    if (existing) return existing;
    var modal = document.createElement('div');
    modal.id = 'fmpModal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:10000;display:none;'
      + 'align-items:center;justify-content:center;'
      + 'background:rgba(5,8,14,0.6);backdrop-filter:blur(8px);';
    modal.innerHTML =
      '<div class="fmp-panel" style="'
      +   'background:var(--console-bg-2, #fff);'
      +   'border:1px solid var(--console-border-hi, #d1d5db);'
      +   'border-radius:14px;width:min(720px,92vw);max-height:84vh;'
      +   'display:flex;flex-direction:column;overflow:hidden;'
      +   'box-shadow:var(--console-shadow, 0 32px 80px rgba(0,0,0,0.4));'
      +   'color:var(--console-text, #0f172a);font-family:var(--font-body, Bricolage Grotesque, system-ui, sans-serif);">'
      +   '<div style="display:flex;align-items:center;justify-content:space-between;'
      +        'padding:16px 20px;border-bottom:1px solid var(--console-border, #e5e7eb);">'
      +     '<div id="fmpTitle" style="font-family:var(--font-display, Bricolage Grotesque);font-size:16px;font-weight:600;">Pick from Library</div>'
      +     '<button onclick="FIDS_MEDIA_PICKER.close()" style="background:transparent;border:1px solid var(--console-border-hi);border-radius:6px;padding:6px 12px;font-size:12px;color:var(--console-text-3);cursor:pointer;">Cancel</button>'
      +   '</div>'
      +   '<div style="padding:12px 20px;border-bottom:1px solid var(--console-border, #e5e7eb);display:flex;gap:8px;align-items:center;flex-wrap:wrap;">'
      +     '<input id="fmpSearch" type="text" placeholder="Search by label…" style="flex:1;min-width:160px;background:var(--console-surface);border:1px solid var(--console-border);padding:7px 10px;border-radius:8px;font-size:12px;color:var(--console-text);">'
      +     '<span id="fmpCount" style="font-family:var(--font-mono, monospace);font-size:11px;color:var(--console-text-3);"></span>'
      +   '</div>'
      +   '<div id="fmpGrid" style="flex:1;overflow-y:auto;padding:14px 20px;display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;"></div>'
      +   '<div id="fmpUploadStrip" style="display:none;border-top:1px solid var(--console-border);padding:14px 20px;background:var(--console-surface-lo);">'
      +     '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;">'
      +       '<div style="font-family:var(--font-mono);font-size:10px;font-weight:700;letter-spacing:0.14em;color:var(--console-text-3);text-transform:uppercase;white-space:nowrap;margin-right:12px;">Upload new</div>'
      +       '<div id="fmpUploadHint" style="font-size:10px;color:var(--console-text-muted);font-style:italic;"></div>'
      +     '</div>'
      +     '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">'
      +       '<input id="fmpUploadFile" type="file" style="flex:1;min-width:160px;font-size:11px;color:var(--console-text-2);">'
      +       '<input id="fmpUploadLabel" type="text" placeholder="Label" style="flex:1;min-width:120px;background:var(--console-surface);border:1px solid var(--console-border);padding:7px 10px;border-radius:8px;font-size:12px;color:var(--console-text);">'
      +       '<button id="fmpUploadBtn" onclick="FIDS_MEDIA_PICKER._submitUpload()" style="background:var(--console-accent);color:var(--console-btn-text);border:none;padding:8px 14px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer;">Upload</button>'
      +     '</div>'
      +     '<div id="fmpUploadFlash" style="font-size:11px;margin-top:6px;min-height:14px;color:var(--console-text-3);"></div>'
      +   '</div>'
      +   '<div id="fmpUploadWho" style="display:none;border-top:1px solid var(--console-border);padding:12px 20px;background:var(--console-surface-lo);font-size:12px;line-height:1.5;color:var(--console-text-2);"></div>'
      + '</div>';
    modal.setAttribute('data-mbar-keep', '');   // v24223 — see _fidsDetachModal
    document.body.appendChild(modal);
    modal.addEventListener('click', function(e) {
      if (e.target === modal) close();
    });
    var sBox = modal.querySelector('#fmpSearch');
    if (sBox) sBox.addEventListener('input', _refreshGrid);
    return modal;
  }

  // v24251 — what an upload may be for each kind of the library, as the
  // worker takes it (UPLOAD_USES in workers/fids-proxy.js, which reads the
  // kind from the file itself): said in the upload hint, offered by the chooser
  var FMP_UPLOAD_TYPES = {
    ads: { accept: 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm', words: 'PNG, JPEG, WebP or GIF, 25 MB at most; MP4 or WebM, 100 MB at most' },
    logo: { accept: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml', words: 'PNG, JPEG, WebP or GIF, 25 MB at most; SVG, 5 MB at most, with no script and no link to another file' },
    background: { accept: 'image/png,image/jpeg,image/webp,image/gif', words: 'PNG, JPEG, WebP or GIF, 25 MB at most' },
    video: { accept: 'video/mp4,video/webm', words: 'MP4 or WebM, 100 MB at most' }
  };

  async function open(options) {
    options = options || {};
    _state.options = options;
    _state.onPick = options.onPick || null;
    var modal = _ensureModal();
    // v24232 — last on the page, so it is drawn over the window it was opened
    // from (the background addresses window has the same z-index), and Esc,
    // which closes the picker first, closes what is seen on top
    try { if (document.body && modal.parentNode === document.body && document.body.lastElementChild !== modal) document.body.appendChild(modal); } catch (e) {}
    modal.style.display = 'flex';
    _state.open = true;

    // Title
    var titleEl = modal.querySelector('#fmpTitle');
    if (titleEl) {
      titleEl.textContent = options.title
        || ('Pick from ' + (CAT_LABELS[options.category] || 'Library'));
    }

    // Upload strip visibility. v24252 — for an Admin only: the worker takes
    // a library upload from an Admin alone, so a Manager who chose a file
    // (a background, say) was always refused. Anyone else reads who can.
    var upStrip = modal.querySelector('#fmpUploadStrip');
    var upWho = modal.querySelector('#fmpUploadWho');
    var upAsked = options.allowUpload !== false;
    var upMay = upAsked && _fmpMayUpload();
    _state.mayUpload = upMay;
    if (upStrip) upStrip.style.display = upMay ? 'block' : 'none';
    if (upWho) {
      upWho.textContent = FMP_ADMIN_ONLY;
      upWho.style.display = (upAsked && !upMay) ? 'block' : 'none';
    }

    // v218.99.15 — Upload-destination hint so users know the file goes to the
    // Media Library, not "just this tab"
    var hintEl = modal.querySelector('#fmpUploadHint');
    var upCat = options.category || 'ads';
    var upKind = /logo$/.test(upCat) ? 'logo' : upCat === 'background' ? 'background' : options.type === 'video' ? 'video' : options.type === 'image' ? 'background' : 'ads';
    if (hintEl) {
      var catLabel = CAT_LABELS[options.category] || 'the Library';
      hintEl.textContent = '→ Goes to Media Library under "' + catLabel + '" · ' + FMP_UPLOAD_TYPES[upKind].words;
    }
    var upFile = modal.querySelector('#fmpUploadFile');
    if (upFile) upFile.setAttribute('accept', FMP_UPLOAD_TYPES[upKind].accept);

    // Load library and render
    await _refreshGrid();
  }

  async function _refreshGrid() {
    var modal = document.getElementById('fmpModal');
    if (!modal) return;
    var grid = modal.querySelector('#fmpGrid');
    var countEl = modal.querySelector('#fmpCount');
    var search = (modal.querySelector('#fmpSearch') || {}).value || '';
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--console-text-3);font-size:13px;">Loading…</div>';

    var lib = null;
    try {
      lib = await window.FIDS_MEDIA.loadLibrary(true);
    } catch (e) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--console-danger);font-size:13px;">Could not load library: ' + _fmpEsc(e && e.message || e) + '</div>';
      return;
    }
    var items = (lib && Array.isArray(lib.items)) ? lib.items : [];
    var opts = _state.options || {};
    var filtered = items.filter(function(it) {
      if (opts.category && (it.category || 'ads') !== opts.category) return false;
      if (opts.type && opts.type !== 'any' && it.type !== opts.type) return false;
      if (search) {
        var s = search.toLowerCase();
        var label = (it.label || '').toLowerCase();
        if (label.indexOf(s) < 0) return false;
      }
      return true;
    });

    if (countEl) countEl.textContent = filtered.length + ' item' + (filtered.length === 1 ? '' : 's');

    if (!filtered.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--console-text-3);font-size:13px;">'
        + 'No items in this category yet.' + (_state.mayUpload ? '<br><span style="font-size:11px;">Use the upload strip below to add one.</span>' : (opts.allowUpload !== false ? '<br><span style="font-size:11px;">An Admin can upload one.</span>' : ''))
        + '</div>';
      return;
    }

    // v24252 — every value an item carries is escaped (_fmpEsc): a label with
    // angle brackets or quotes broke its card. The id goes in data-item-id
    // alone, and the click reads it back from there.
    grid.innerHTML = filtered.map(function(it) {
      var thumb;
      if (it.type === 'image' && it.url) {
        thumb = '<img src="' + _fmpEsc(it.url) + '" style="width:100%;height:100px;object-fit:contain;background:var(--console-surface-lo);" alt="">';
      } else if (it.source === 'youtube') {
        var ytId = /^[A-Za-z0-9_-]+$/.test(String(it.ytId || '')) ? it.ytId : '';
        thumb = '<div style="width:100%;height:100px;background:#000 url(\'https://img.youtube.com/vi/' + ytId + '/mqdefault.jpg\') center/cover;"></div>';
      } else if (it.url) {
        thumb = '<video src="' + _fmpEsc(it.url) + '" style="width:100%;height:100px;object-fit:cover;background:#000;" muted></video>';
      } else {
        thumb = '<div style="width:100%;height:100px;background:var(--console-surface);display:flex;align-items:center;justify-content:center;color:var(--console-text-3);font-size:11px;">no preview</div>';
      }
      return '<button class="fmp-card" data-item-id="' + _fmpEsc(it.id) + '" onclick="FIDS_MEDIA_PICKER._select(this.getAttribute(\'data-item-id\'))" style="'
        + 'appearance:none;background:var(--console-card,#fff);border:1px solid var(--console-border);border-radius:8px;'
        + 'padding:0;cursor:pointer;overflow:hidden;text-align:left;transition:all .15s ease;display:flex;flex-direction:column;">'
        + thumb
        + '<div style="padding:8px 10px;font-size:11px;color:var(--console-text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _fmpEsc(it.label || '(unlabeled)') + '</div>'
        + '</button>';
    }).join('');

    // Hover effect
    grid.querySelectorAll('.fmp-card').forEach(function(card) {
      card.addEventListener('mouseenter', function() { card.style.borderColor = 'var(--console-accent)'; card.style.transform = 'translateY(-1px)'; });
      card.addEventListener('mouseleave', function() { card.style.borderColor = 'var(--console-border)'; card.style.transform = 'none'; });
    });
  }

  function _select(itemId) {
    var lib = window.FIDS_MEDIA && window.FIDS_MEDIA.getLibrary && window.FIDS_MEDIA.getLibrary();
    var items = (lib && Array.isArray(lib.items)) ? lib.items : [];
    var item = items.find(function(x) { return x.id === itemId; });
    if (!item) return;
    var cb = _state.onPick;
    close();
    if (typeof cb === 'function') {
      try { cb(item); } catch (e) { console.error('[FMP] onPick threw:', e); }
    }
  }

  function _flashUpload(msg, kind) {
    var fl = document.querySelector('#fmpUploadFlash');
    if (!fl) return;
    var colors = { error: 'var(--console-danger)', success: 'var(--console-success)', info: 'var(--console-text-3)' };
    fl.style.color = colors[kind] || colors.info;
    fl.textContent = msg || '';
  }

  async function _submitUpload() {
    var opts = _state.options || {};
    // v24252 — the worker takes a library upload from an Admin only
    if (!_fmpMayUpload()) return _flashUpload(FMP_ADMIN_ONLY, 'error');
    var fileInput = document.querySelector('#fmpUploadFile');
    var labelInput = document.querySelector('#fmpUploadLabel');
    if (!fileInput || !fileInput.files || !fileInput.files[0]) {
      return _flashUpload('Pick a file first.', 'error');
    }
    var file = fileInput.files[0];
    var label = (labelInput && labelInput.value || '').trim() || file.name.replace(/\.[^.]+$/, '');

    // Optional type guard
    if (opts.type === 'image' && !/^image\//.test(file.type)) {
      return _flashUpload('This picker only accepts images.', 'error');
    }
    if (opts.type === 'video' && !/^video\//.test(file.type)) {
      return _flashUpload('This picker only accepts videos.', 'error');
    }

    _flashUpload('Uploading…', 'info');
    try {
      var item = await window.FIDS_MEDIA.uploadFile(file, label, opts.category || 'ads');
      _flashUpload('✓ Uploaded — pick it from the grid above.', 'success');
      fileInput.value = '';
      if (labelInput) labelInput.value = '';
      await _refreshGrid();
      // Auto-scroll to the new item if present
      setTimeout(function() {
        var card = null;
        try { card = document.querySelector('.fmp-card[data-item-id="' + ((window.CSS && CSS.escape) ? CSS.escape(String(item.id)) : String(item.id)) + '"]'); } catch (e2) {}
        if (card) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }, 100);
    } catch (e) {
      _flashUpload('Upload failed: ' + (e.message || e), 'error');
    }
  }

  function close() {
    var modal = document.getElementById('fmpModal');
    if (modal) modal.style.display = 'none';
    _state.open = false;
    _state.onPick = null;
  }

  // ESC to close. v24232 — on the four boards fids-core.js loads before this
  // file, so the board (_fidsEscape) hears Esc first, closes this window
  // itself and marks the press used; this listener then leaves it alone and
  // does nothing. It only matters on a page that loads this file without
  // fids-core.js (none today), where it closes the picker and marks the press.
  document.addEventListener('keydown', function(e) {
    if (_state.open && e.key === 'Escape' && !e.defaultPrevented) { close(); e.preventDefault(); }
  });

  return { open: open, close: close, _select: _select, _submitUpload: _submitUpload };
})();

