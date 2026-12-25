/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   THE BOARD MENU — what the Board and Search dropdowns of the menu bar do.
   v24285 — only what works and is needed: the console (FIDS Console) and
   its Customize, Airport, Media, Stock pictures and Users parts are gone,
   with their code; the settings page has what they did.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

// ── Load menu.html into the page ──────────────────────────────────────────
// Fetch-based loader. Init runs after the fragment is in the DOM — no timeout races.
(async function loadMenuFragment() {
  try {
    // v23800 — THE MARKUP IS BUSTED LIKE EVERYTHING ELSE. menu.js carries
    // ?v=<build tag> from the HTML, and the fragment it reads goes with it:
    // a stale fragment against a fresh script is a menu whose newest
    // controls are not there, with no error to explain it.
    const _mv = (typeof FIDS_BUILD_TAG !== 'undefined') ? FIDS_BUILD_TAG : Date.now();
    const res = await fetch('menu.html?v=' + encodeURIComponent(_mv), { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.insertBefore(container, document.body.firstChild);
    // v24200 (review) — the words a visitor reads in it (Board, Search) from
    // the store, in the lead language of the board, as the boards fill their
    // own markup at load (BoardStrings.applyStatic); a change of the languages
    // paints them again with the rest of the page (BoardStrings.langsChanged)
    try { if (typeof BoardStrings !== 'undefined' && BoardStrings.applyStatic) BoardStrings.applyStatic(container); } catch (e) {}
    // Initialize after insertion — menu elements now exist
    if (typeof _syncMenu === 'function') _syncMenu();
  } catch (err) {
    console.error('[menu] Failed to load menu.html:', err);
  }
})();

// The air traffic screen (traffic.html) is offered only at an airport that
// has one (window.FIDS_TRAFFIC_AIRPORTS, fids-core.js): its button on the
// visitor bar (menubar.js). Called here and by changeScreenType (fids-core.js).
function _menuSyncDisplay(val) {
  var tAp = String((document.getElementById('apSel') || {}).value || '').toUpperCase();
  var tHas = !!(window.FIDS_TRAFFIC_AIRPORTS || {})[tAp];
  var tBtn = document.getElementById('mbarTraffic');
  if (tBtn) tBtn.style.display = tHas ? '' : 'none';
}

function _syncMenu() {
  // Air traffic in the bar
  _menuSyncDisplay(typeof screenType !== 'undefined' ? screenType : 'main');

  // Departures or arrivals
  ['dep','arr','rotate'].forEach(function(m) {
    var btn = document.getElementById('menuMode_' + m);
    if (btn) btn.classList.toggle('active', (typeof viewMode !== 'undefined' ? viewMode : 'rotate') === m);
  });

  // How the screen stands, and the three Show only lists
  try { _menuFillScreenFilters(); } catch (e) {}

  // Languages
  if (typeof langs !== 'undefined') {
    ['en','fr','es','de','it','pt','ja','zh','ar'].forEach(function(l) {
      var btn = document.getElementById('menuLang_' + l);
      if (btn) btn.classList.toggle('active', langs.indexOf(l) !== -1);
    });
  }

  // The colour sets this browser holds that the airport does not
  try { _cuPaintKeptSets(); } catch (e) {}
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
  if (currentPage === 'traffic' && target === 'traffic') return;
  if (currentPage === target) {
    var sel = document.getElementById('screenTypeSel');
    if (sel) sel.value = type;
    if (typeof changeScreenType === 'function') changeScreenType(type);
    setTimeout(_syncMenu, 300);
    return;
  }

  var ap = (document.getElementById('apSel') || {}).value || 'YQM';
  var mode = (typeof LIVE_MODE !== 'undefined' && LIVE_MODE) ? 'live' : 'demo';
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
  try { if (typeof _fidsBrainStep !== 'undefined') _fidsBrainStep = ''; } catch (e) {}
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

// The Back of the phone gate and belt screens (gidsNavBack, fids-core.js)
function menuGoToPicker() {
  window.location.href = 'picker.html';
}

// v24200 — LOGOUT ENDS THE SESSION, IN BOTH STORES, AND THIS SCREEN STAYS UP.
// It cleared sessionStorage only, while the token reader looks at the durable
// localStorage copy first, so the next load was signed in again for up to
// 24 hours. fidsSignOut (fids-core.js) clears the four keys clearToken in
// auth.js clears; the page then reloads as itself, signed out, without the
// login or live words in its address that would open the login dialog again.
function menuLogout() {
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

// v24227 — the look of an airport is saved by an Admin, or by a Manager of
// that airport (the airports of their account, fidsCanChangeAirport in
// fids-core.js). The worker decides each save from the account itself.
function _menuIsAdmin() {
  try { return typeof fidsSignedInRole === 'function' && fidsSignedInRole() === 'admin'; } catch (e) { return false; }
}
function _menuMayPublish(code) {
  try {
    if (_menuIsAdmin()) return true;
    return typeof fidsSignedInRole === 'function' && fidsSignedInRole() === 'operator' &&
      typeof fidsCanChangeAirport === 'function' && fidsCanChangeAirport(code);
  } catch (e) { return false; }
}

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
// handed out, so the one save of the menu (the colour sets this browser
// holds, Save to the airport) agrees with what the boards show.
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
    }
    // (any other 401: the session is fine, this request was refused on its
    // own merits; the caller says so)
  }
  return res;
}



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
   COLOUR SETS THIS BROWSER HOLDS (Board)
   v24260 — the colour sets of an airport are made, used and removed on the
   settings page (Look, Colours), by an Admin or a Manager of the airport.
   Until v24227 a set a Manager saved here stayed in this browser, and so did
   the sets of the older preset grid and the own colours of one screen. The
   settings page cannot see them, so the ones that are not in the list of this
   airport are offered here, to whoever may change it.
   v24285 — as one line, Colour sets in this browser, with one button, Save to
   the airport, which adds them all to the list of the airport. Nothing is sent
   before it is pressed, the look of the boards does not change, and with
   nothing to offer nothing shows.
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
// The sets this browser holds that the list of the airport does not have,
// by id and by name and colours. The old menu copied the sets of every
// airport opened in this browser, so one may belong to another airport.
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
  host.textContent = '';
  var make = function (tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
  if (sets.length) {
    var row = make('div', 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;');
    var line = make('span', 'flex:1;min-width:0;', 'Colour sets in this browser');
    line.title = sets.map(function (p) { return p.name; }).join(', ');
    row.appendChild(line);
    var save = make('button', '', 'Save to the airport');
    save.type = 'button';
    save.id = 'cuKeptSave';
    save.className = 'sm-pill';
    save.disabled = _cuKeptBusy;
    save.onclick = function () { cuSaveKeptSets(); };
    row.appendChild(save);
    host.appendChild(row);
  }
  if (said) host.appendChild(make('div', 'margin-top:6px;color:' + (said.bad ? '#f87171' : '#34d399') + ';', said.text));
}
// The sets of an airport are one list, sent whole: read it, add these.
function cuSaveKeptSets() {
  var code = _acCurrentCode();
  if (_cuKeptBusy || !_acGetToken() || !_menuMayPublish(code)) return;
  var sets = _cuKeptSets(code);
  if (!sets.length) return;
  var url = _AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code);
  var end = function (text, bad) {
    _cuKeptBusy = false;
    _cuKeptSaid = { code: code, text: text, bad: !!bad };
    try { _cuPaintKeptSets(); } catch (e) {}
  };
  _cuKeptBusy = true;
  _cuPaintKeptSets();
  return fetch(url, { cache: 'no-cache' })
    .then(function (res) {
      if (res.status === 404) return {};   // nothing saved for the airport yet
      if (!res.ok) throw new Error('read HTTP ' + res.status);
      return res.json();
    })
    .then(function (cfg) {
      var mineIds = sets.map(function (p) { return p.id; });
      var list = (cfg && Array.isArray(cfg.presets) ? cfg.presets : []).filter(function (p) { return p && mineIds.indexOf(p.id) < 0; });
      // one name, one set, as on the settings page: a name in use gets a number
      var used = list.map(function (p) { return _cuSetName(p.name).toLowerCase(); });
      sets.forEach(function (set) {
        var asked = set.name, name = asked;
        for (var n = 2; used.indexOf(name.toLowerCase()) >= 0; n++) name = asked.slice(0, 36) + ' ' + n;
        set.name = name;
        used.push(name.toLowerCase());
      });
      return _acFetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ presets: list.concat(sets) }) });
    })
    .then(function (res) { return res.ok ? res.json() : null; })
    .then(function (out) {
      var kept = out && out.config && Array.isArray(out.config.presets) && sets.every(function (set) {
        return out.config.presets.some(function (p) { return p && p.id === set.id; });
      });
      if (!kept) throw new Error('not kept');
      // this screen reads the airport again, so the sets leave this line
      // (at once: v24290, not when the brain of the airport next says so)
      return (typeof refreshAirportConfig === 'function') ? refreshAirportConfig(code, 'now') : null;
    })
    .then(function () { end('Saved: the colour sets of ' + code + ' on the settings page (Look, Colours) have them now. The boards did not change.'); })
    .catch(function () { end('Not saved. Check the connection or sign in again, then press it once more.', true); });
}
// and again when the airport record arrives or changes, or the session does
try {
  ['fids-airport-config-ready', 'fids-signed-in-change'].forEach(function (t) {
    window.addEventListener(t, function () { setTimeout(function () { try { _cuPaintKeptSets(); } catch (e) {} }, 0); });
  });
} catch (e) {}
