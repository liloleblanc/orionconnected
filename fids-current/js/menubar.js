/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 MENU BAR — the top control bar becomes a titled menu bar that AUTO-HIDES:
   slides away after 8s idle so it can never block the banner; a thin
   hot-zone at the top edge (or any touch at the top) brings it back.
   Existing controls are re-parented into the dropdowns, so every control
   keeps its original id and handler — no behavior is duplicated here.

   v24285 — ONLY WHAT WORKS AND IS NEEDED. Signed in, the bar is the
   Settings page link, Display, Operations, Board, Search and, at the right,
   Sign out; nothing else. Customize, Airport, Media, Stock pictures, Users,
   Options and the console (FIDS Console) are gone: the settings page has
   what they did. On a screen of 700 px or less a signed-in person gets the
   same short list, drawn as a simple sheet down the screen.

   v24200 — FOR SIGNED-IN STAFF; A VISITOR MOVES AROUND AND LOOKS. With
   nobody signed in (fidsSignedIn in fids-core.js: a valid, unexpired session
   token) a visitor gets four things of the bar and nothing else: the screen
   type and the gate or belt (Display), the search box in the bar (on the
   departures and arrivals board: v24233), Find a Flight (Search) and the
   Show only filters with Clear Filters (Board, on the departures and
   arrivals board: v24285). What a visitor may use carries the class
   mbar-visitor (marked here for the bar, in menu.html for the two
   sections), and menu.css draws nothing else of the bar, its dropdowns or
   those sections on a page without html.fids-signed-in.
   For a visitor the hot zone and a touch at the top bring the bar on a screen
   over 700 px wide and it folds as it does for staff; it stays folded at
   load, and at 700 px and under a visitor gets no bar at all. Only the
   visitor dropdowns open for a visitor; a staff dropdown never does, and the
   end of a session shuts every dropdown and folds the bar. A session that
   starts while the page is up (fids-signed-in-change) shows the staff bar.
   Sign in with the Sign in button at the right end of the bar (v24204), or
   with login in the address of the board (see README).
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function () {
  'use strict';

  var HIDE_AFTER_MS = 8000;
  // v24200 — the one class of what a visitor may use, and the width over which
  // a visitor gets the bar (menu.css: 700 px)
  var VISITOR = 'mbar-visitor';
  // v24286 — or the phone width of the page (fids.html: 800px, its phone list)
  var WIDE_PX = Math.max(700, +window.ocPhoneMaxW || 0);
  // v24226 — the settings page, linked first in the bar for staff
  var SETTINGS_PAGE = 'https://settings.orionconnected.com/';
  // v24266 — a link to the settings page opens it on the airport of this board,
  // not on the last airport used there. Its ?ap= is written when the link is
  // pressed (by mouse, finger or key), so a board that changed airport since
  // the menu loaded opens the right one.
  // v24278 — and which board it is (?from=, with the gate of a gate board), so
  // Esc and Back to the board on the settings page come back to this one.
  function boardNow() {
    var kind = '', page = '', gate = '';
    try { kind = typeof screenType !== 'undefined' && screenType ? String(screenType) : ''; } catch (e) {}
    try { page = String(document.body.getAttribute('data-page') || ''); } catch (e) {}
    // a gate or belt page is main until its flights are in
    var from = kind === 'gate' ? 'gids' : kind === 'baggage' ? 'bids' : (page === 'gids' || page === 'bids') ? page : 'fids';
    if (from === 'gids') {
      try { gate = String((document.getElementById('subScreenSel') || {}).value || ''); } catch (e) {}
      if (!/^[A-Za-z]?[0-9]{1,3}[A-Za-z]?$/.test(gate)) gate = '';
    }
    return 'from=' + from + (gate ? '&gate=' + encodeURIComponent(gate) : '');
  }
  function settingsAddress(href) {
    var ap = '';
    try { ap = String((document.getElementById('apSel') || {}).value || sessionStorage.getItem('fids_airport') || localStorage.getItem('fids_airport') || ''); } catch (e) {}
    ap = ap.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    var at = String(href || '').indexOf('#');
    return SETTINGS_PAGE + '?' + (ap.length >= 3 ? 'ap=' + encodeURIComponent(ap) + '&' : '') + boardNow() + (at < 0 ? '' : String(href).slice(at));
  }
  function settingsForThisBoard(e) {
    try {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (a && String(a.href).indexOf(SETTINGS_PAGE) === 0) a.href = settingsAddress(a.href);
    } catch (err) {}
  }
  ['pointerdown', 'focusin', 'click'].forEach(function (t) { document.addEventListener(t, settingsForThisBoard, true); });

  function signedIn() {
    try { return typeof window.fidsSignedIn === 'function' && window.fidsSignedIn() === true; } catch (e) { return false; }
  }
  function wide() { return (window.innerWidth || 0) > WIDE_PX; }
  // staff get the bar on any screen, a visitor on a wide one
  function barAllowed() { return signedIn() || wide(); }
  // v24230 — a gate correction and a test flight are for an Admin, or a
  // Manager of the airport of this board (_fidsOpsMay in fids-core.js, as
  // the worker decides)
  function opsMay() {
    try { return typeof window._fidsOpsMay === 'function' && window._fidsOpsMay() === true; } catch (e) { return false; }
  }

  // v24200 (review) — THE WORDS A VISITOR READS IN THE BAR: the titles of the
  // visitor dropdowns (Display, Board, Search) and the Screen type label. They
  // are store words (board-strings.js) in the lead language of the board, the
  // first of its pair (French first at an airport of Quebec): the language of
  // the fixed one-language words of the boards (data-i18n-one,
  // BoardStrings.loaderLine), never the rotation. A change of the languages
  // paints them again (BoardStrings.onLangs). The staff words stay English.
  var painted = [];
  function storeWord(key, en) {
    try {
      var B = window.BoardStrings;
      if (B && typeof B.bs === 'function' && typeof B.bootLangs === 'function') {
        var l = B.bootLangs()[0] || 'en', w = B.bs(key, l);
        if (w) return { text: w, lang: l };
      }
    } catch (e) {}
    return { text: en, lang: '' };
  }
  function esc(v) {
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/\x22/g, '&quot;').replace(/\x27/g, '&#39;');
  }
  function paint(p) {
    var w = storeWord(p.key, p.en);
    if (p.title) p.el.innerHTML = esc(w.text) + '<span class="car">▾</span>';
    else p.el.textContent = w.text;
    try { if (w.lang && window.BoardStrings.setLang) window.BoardStrings.setLang(p.el, w.lang); } catch (e) {}
  }
  function storeLabel(el, key, en, title) {
    var p = { el: el, key: key, en: en, title: !!title };
    painted.push(p);
    paint(p);
  }
  function repaint() { painted.forEach(paint); }

  function init() {
    var ctrl = document.querySelector('.ctrl');
    if (!ctrl || ctrl._mbarDone) return;
    ctrl._mbarDone = true;

    // ── styles ──────────────────────────────────────────────────────────
    var st = document.createElement('style');
    st.textContent = ''
      // fids.css carries a legacy kill rule `.ctrl,.ap-panel{display:none !important}`
      // (pre-menu-bar kiosk patch) — out-specify it so the bar and the airport
      // panel actually render; the auto-hide below owns visibility from here.
      + 'body .ctrl.show{display:flex !important;}'
      + 'body .ap-panel:not(.hidden){display:block !important;}'
      // light-board adaptation — on light themes the bar itself goes light
      + 'body.fids-light-board .ctrl{background:rgba(233,238,243,0.97) !important;box-shadow:0 2px 12px rgba(13,36,64,0.18) !important;}'
      + 'body.fids-light-board .mbar-title{color:#16283C;}'
      + 'body.fids-light-board .mbar-title:hover{background:rgba(13,36,64,.08);}'
      + 'body.fids-light-board .mbar-group.open .mbar-title{background:rgba(13,36,64,.12);color:#0d2440;}'
      + 'body.fids-light-board .mbar-panel{background:#ffffff;border-color:#C7D2DD;box-shadow:0 12px 30px rgba(13,36,64,.25);}'
      + 'body.fids-light-board .mbar-link{color:#31435a;}'
      + 'body.fids-light-board .mbar-link:hover{background:rgba(13,36,64,.07);color:#0d2440;}'
      + 'body.fids-light-board .mbar-sec{color:#6b7c92;}'
      // v23215 — the sections of menu.html go dark-ink on light boards: their
      // words were white for the dark dropdown, and the panel is white there.
      + 'body.fids-light-board .mbar-panel .sm-tab-content,'
      + 'body.fids-light-board .mbar-panel .sm-tab-content *{color:#16283C !important;}'
      + 'body.fids-light-board .mbar-panel select,'
      + 'body.fids-light-board .mbar-panel option,'
      + 'body.fids-light-board .mbar-panel input{color:#16283C !important;background:#ffffff !important;border-color:#C7D2DD !important;}'
      + 'body.fids-light-board .mbar-panel .mbar-sec{color:#6b7c92 !important;}'
      // the sections of menu.html (Board, Search) in wide scrollable panels
      + '.mbar-panel.mbar-wide{width:470px;max-width:min(94vw,540px);max-height:74vh;overflow-y:auto;overscroll-behavior:contain;}'
      + '.mbar-panel.mbar-wide .sm-tab-content{display:block !important;position:static !important;max-height:none !important;overflow:visible !important;padding:0 !important;}'
      // Slim bar — the board should own the screen; the admin bar is a visitor.
      + '.ctrl{transition:transform .3s ease, opacity .3s ease;padding:3px 14px !important;'
      +   'min-height:34px !important;gap:3px 10px !important;border-bottom-width:1px !important;}'
      + '.ctrl .search-wrap{padding:2px 8px !important;}'
      + 'body.mbar-hidden .ctrl{transform:translateY(-115%);opacity:0;pointer-events:none;}'
      + '#mbarHotzone{position:fixed;top:0;left:0;right:0;height:14px;z-index:99998;background:transparent;}'
      + '.mbar-group{position:relative;display:inline-flex;}'
      + '.mbar-title{background:transparent;border:none;color:#e6e9ee;font-weight:700;font-size:13px;'
      +   'letter-spacing:.6px;padding:4px 11px;cursor:pointer;border-radius:7px;font-family:inherit;white-space:nowrap;}'
      + '.mbar-title:hover{background:rgba(255,255,255,.1);}'
      + '.mbar-group.open .mbar-title{background:rgba(255,255,255,.14);color:#fff;}'
      + '.mbar-title .car{opacity:.55;font-size:10px;margin-left:5px;}'
      + '.mbar-panel{display:none;position:absolute;top:calc(100% + 6px);left:0;background:#1b2230;'
      +   'border:1px solid #313b4e;border-radius:11px;padding:12px;z-index:99999;min-width:250px;'
      +   'box-shadow:0 12px 30px rgba(0,0,0,.5);}'
      + '.mbar-group.open .mbar-panel{display:flex;flex-direction:column;gap:9px;}'
      + '.mbar-panel select{width:100% !important;min-height:32px;}'
      + '.mbar-panel .mbar-sec{font-size:10px;letter-spacing:1.2px;color:#8b96a5;font-weight:800;'
      +   'text-transform:uppercase;margin:3px 0 -3px;}'
      + '.mbar-link{background:transparent;border:none;color:#cdd6e4;text-align:left;font-size:13px;'
      +   'font-weight:600;padding:7px 9px;border-radius:7px;cursor:pointer;font-family:inherit;}'
      + '.mbar-link:hover{background:rgba(255,255,255,.09);color:#fff;}'
      // v24285 — what is not for this kind of board: Show only and the
      // departures or arrivals of Board on a gate, belt or air traffic
      // screen, a gate correction off a gate screen, a test flight off the
      // departures board and the gate screen (syncScreen below)
      + '.ctrl .mbar-off,.ctrl[data-mbar-screen]:not([data-mbar-screen="main"]) .mbar-main-only{display:none !important;}'
      // a visitor has nothing of Board off the departures and arrivals board
      + 'html:not(.fids-signed-in) .ctrl[data-mbar-screen]:not([data-mbar-screen="main"]) .mbar-board{display:none !important;}'
      // v24204 — Sign in: at the right end, outlined, and only while signed out
      + '.ctrl .mbar-signin{margin-left:auto;border:1px solid rgba(255,255,255,.35);}'
      + 'body.fids-light-board .ctrl .mbar-signin{border-color:rgba(13,36,64,.35);}'
      + 'html.fids-signed-in .ctrl .mbar-signin{display:none !important;}'
      // v24285 — Sign out: at the right end of whatever row it is on, and
      // only while signed in
      + '.ctrl .mbar-signout{margin-left:auto;border:1px solid rgba(255,255,255,.35);}'
      + 'body.fids-light-board .ctrl .mbar-signout{border-color:rgba(13,36,64,.35);}'
      + 'html:not(.fids-signed-in) .ctrl .mbar-signout{display:none !important;}'
      // v24226 — the Settings page link: a plain link that looks like a title
      // of the bar (it is not one: the code that walks .mbar-title, and its
      // language, are for the dropdowns)
      + '.ctrl a.mbar-settings-page{display:inline-flex;align-items:center;text-decoration:none;color:#e6e9ee;'
      +   'font-weight:700;font-size:13px;letter-spacing:.6px;padding:4px 11px;border-radius:7px;font-family:inherit;white-space:nowrap;}'
      + '.ctrl a.mbar-settings-page:hover{background:rgba(255,255,255,.1);color:#fff;}'
      + '.ctrl a.mbar-settings-page .car{opacity:.55;font-size:10px;margin-left:5px;}'
      + 'body.fids-light-board .ctrl a.mbar-settings-page{color:#16283C;}'
      + 'body.fids-light-board .ctrl a.mbar-settings-page:hover{background:rgba(13,36,64,.08);}'
      + 'html:not(.fids-signed-in) .ctrl .mbar-settings-page{display:none !important;}'
      // v24285 — A NARROW SCREEN, SIGNED IN: THE SAME SHORT LIST AS A SHEET.
      // The bar runs down the screen, each title over its own part, the parts
      // in the flow of the sheet instead of floating over the board.
      + '@media (max-width:' + WIDE_PX + 'px){'
      +   'html.fids-signed-in body .ctrl.show{flex-direction:column !important;flex-wrap:nowrap !important;align-items:stretch !important;max-height:88vh;overflow-y:auto;overscroll-behavior:contain;}'
      +   'html.fids-signed-in .ctrl .mbar-group{display:flex;flex-direction:column;}'
      +   'html.fids-signed-in .ctrl .mbar-title,html.fids-signed-in .ctrl a.mbar-settings-page{text-align:left;padding:9px 11px;}'
      +   'html.fids-signed-in .ctrl .mbar-signout{margin-left:0;}'
      +   'html.fids-signed-in .ctrl .mbar-panel{position:static;width:auto !important;max-width:none !important;min-width:0;max-height:none;margin:2px 0 6px;box-shadow:none;}'
      +   'html.fids-signed-in .ctrl .search-wrap{margin:4px 0;}'
      + '}';
    document.head.appendChild(st);

    // ── helpers ─────────────────────────────────────────────────────────
    function group(title, visitor, key) {
      var g = document.createElement('div'); g.className = 'mbar-group';
      if (visitor) g.classList.add(VISITOR);
      var b = document.createElement('button'); b.className = 'mbar-title';
      if (key) storeLabel(b, key, title, true);   // a visitor title, from the store
      else b.innerHTML = title + '<span class="car">▾</span>';
      var p = document.createElement('div'); p.className = 'mbar-panel';
      // clicks INSIDE a dropdown must not bubble to the document closer —
      // selects/buttons were vanishing mid-click, closing the dropdown.
      p.addEventListener('click', function (e) { e.stopPropagation(); });
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!mayOpen(g)) { closeAll(); return; }   // v24200 — a visitor opens only a visitor dropdown
        var was = g.classList.contains('open');
        closeAll();
        if (!was) g.classList.add('open');
        // v22939 — repaint the moved controls from live state before showing
        // them, so a panel cannot show a stale value whichever code path last
        // changed it.
        if (!was && typeof window._syncMenu === 'function') {
          try { window._syncMenu(); } catch (err) {}
        }
        if (!was) keepOnScreen(p);
        armHide();
      });
      g.appendChild(b); g.appendChild(p);
      return { root: g, panel: p };
    }
    // v24260 — A DROPDOWN STAYS ON THE SCREEN. One that would pass the right
    // edge moves left by just what is missing, and never past the left edge.
    function keepOnScreen(p) {
      try {
        p.style.left = '0px';
        if (!wide()) return;   // the sheet of a narrow screen: in the flow
        var r = p.getBoundingClientRect();
        var over = Math.ceil(r.right - (document.documentElement.clientWidth - 8));
        over = Math.min(over, Math.floor(r.left - 8));
        if (over > 0) p.style.left = -over + 'px';
      } catch (e) {}
    }
    function closeAll() {
      document.querySelectorAll('.mbar-group.open').forEach(function (x) { x.classList.remove('open'); });
    }
    // v24200 — staff open every dropdown; a visitor only one marked for
    // visitors, on a wide screen
    function mayOpen(g) {
      return signedIn() || (wide() && g.classList.contains(VISITOR));
    }
    // v24200 — signed out, no staff dropdown stays open
    function closeStaff() {
      document.querySelectorAll('.mbar-group.open').forEach(function (x) {
        if (!x.classList.contains(VISITOR)) x.classList.remove('open');
      });
    }
    function move(id, panel, label, visitor, key) {
      var el = document.getElementById(id);
      if (!el) return null;
      if (label) {
        var s = document.createElement('div'); s.className = 'mbar-sec';
        if (key) storeLabel(s, key, label); else s.textContent = label;
        if (visitor) s.classList.add(VISITOR);
        panel.appendChild(s);
      }
      panel.appendChild(el);
      if (visitor) el.classList.add(VISITOR);
      // NB: never touch el.style.display — several controls (the correction
      // button, the gate box) are shown and hidden by their inline display.
      return el;
    }

    // ── build the bar ───────────────────────────────────────────────────
    var stw = ctrl.querySelector('.screen-type-wrap');

    // v24200 — Display is a visitor dropdown: the screen type and the gate or
    // belt are for visitors, the rest of it (the Airport button, the one
    // airport search) is not.
    var gDisplay = group('Display', true, 'barDisplay');
    move('screenTypeSel', gDisplay.panel, 'Screen type', true, 'barScreenType');
    // v24233 — THE GATE OR BELT BOX HAS A HEADING: Gate over the gates of a
    // gate screen, Belt over the belts of the baggage hall, store words in the
    // lead language of the board (gateWord, appBelt), shown with the box
    // (syncScreen below).
    var subHead = null, subPaint = null;
    if (document.getElementById('subScreenSel')) {
      subHead = document.createElement('div');
      subHead.className = 'mbar-sec ' + VISITOR;
      subHead.id = 'mbarSubHead';
      subHead.style.display = 'none';
      gDisplay.panel.appendChild(subHead);
      subPaint = { el: subHead, key: 'gateWord', en: 'Gate', title: false };
      painted.push(subPaint);
    }
    move('subScreenSel', gDisplay.panel, '', true);
    // The air traffic screen (traffic.html): a visitor button, shown only at
    // an airport that has one (_menuSyncDisplay in menu.js), and never on
    // that screen itself.
    if (document.body.getAttribute('data-page') !== 'traffic') {
      var tb = document.createElement('button');
      tb.className = 'mbar-link ' + VISITOR;
      tb.id = 'mbarTraffic';
      tb.style.display = 'none';
      storeLabel(tb, 'trafficTitle', 'Air traffic');
      tb.addEventListener('click', function () {
        closeAll();
        try { if (typeof window.menuChangeDisplay === 'function') window.menuChangeDisplay('traffic'); } catch (e) {}
      });
      gDisplay.panel.appendChild(tb);
    }
    var apBtn = document.getElementById('btnAirport');
    if (apBtn) { gDisplay.panel.appendChild(apBtn); }

    // v24285 — OPERATIONS: the gate correction (a gate screen) and the test
    // flight (the departures board and a gate screen), for the people who
    // may use them at the airport of this board, and nobody else. With
    // neither for this kind of board it is not in the bar.
    var gOps = group('Operations');
    var tfBtn = move('testFlightBtn', gOps.panel);
    var ovBtn = move('overrideBtn', gOps.panel);

    // v24285 — Board and Search, the two sections of menu.html. Both are
    // visitor dropdowns (their content carries mbar-visitor) and are built at
    // any width: the fragment loads async, so it is polled for.
    var SECTIONS = [
      { title: 'Board',  tab: 'smTab_display', key: 'barBoard', cls: 'mbar-board' },
      { title: 'Search', tab: 'smTab_search',  key: 'barSearch', cls: 'mbar-search' }
    ];
    var made = {};
    var anchor = document.createComment('mbar-sections');
    function buildSections() {
      SECTIONS.forEach(function (s) {
        if (made[s.tab]) return;
        var content = document.getElementById(s.tab);
        if (!content) return;
        var g = group(s.title, true, s.key);
        g.root.classList.add(s.cls);
        g.panel.classList.add('mbar-wide');
        g.panel.appendChild(content);
        ctrl.insertBefore(g.root, anchor);
        made[s.tab] = g;
      });
      return made.smTab_display && made.smTab_search;
    }

    // the order of the bar: Settings page, Display, Operations, Board, Search
    ctrl.insertBefore(gDisplay.root, ctrl.firstChild);
    ctrl.insertBefore(gOps.root, gDisplay.root.nextSibling);
    ctrl.insertBefore(anchor, gOps.root.nextSibling);
    var tries = 0;
    if (!buildSections()) {
      var poll = setInterval(function () {
        if (buildSections() || ++tries > 40) clearInterval(poll);
      }, 250);
    }

    // v24226 — THE SETTINGS PAGE, FIRST IN THE BAR, FOR STAFF ONLY: a plain
    // link, in a new tab. It is a staff part of the bar (no mbar-visitor), so
    // menu.css draws none of it signed out, and the rule above says the same.
    var settingsPage = document.createElement('a');
    settingsPage.id = 'mbarSettingsPage';
    settingsPage.className = 'mbar-settings-page';
    settingsPage.href = SETTINGS_PAGE;
    settingsPage.target = '_blank';
    settingsPage.rel = 'noopener noreferrer';
    settingsPage.title = 'Opens the settings page in a new tab';
    settingsPage.textContent = 'Settings page';
    var settingsArrow = document.createElement('span');
    settingsArrow.className = 'car';
    settingsArrow.textContent = '↗';
    settingsPage.appendChild(settingsArrow);
    settingsPage.addEventListener('click', function () { closeAll(); });
    ctrl.insertBefore(settingsPage, gDisplay.root);

    // search stays inline in the bar (right of the titles); status info stays right.
    if (stw) stw.style.display = 'none'; // now-empty original wrapper
    // v24200 — the search box is for visitors too (the status info is not)
    var sw = ctrl.querySelector('.search-wrap');
    if (sw) sw.classList.add(VISITOR);

    // v24233 — THE SEARCH BOX OF THE BAR IS FOR THE DEPARTURES AND ARRIVALS
    // BOARD. It narrows the rows of that board (onSearch feeds render() in
    // fids-core.js): it is not shown on a gate screen, the baggage hall or
    // the air traffic screen. Find a Flight (the Search dropdown, menu.js)
    // finds a flight on every screen and opens its gate or belt.
    // The screen type is the one of the board (screenType in fids-core.js),
    // heard when it changes (fids-screen-type-change, changeScreenType) and
    // read again whenever the bar is brought down. Before the first change a
    // gate page or a baggage page is what its name says (body data-page).
    // v24285 — the same kind decides what Board and Operations show
    // (data-mbar-screen on the bar, and mbar-off on a button of Operations).
    var lastType = '';
    function screenKind() {
      var pg = document.body.getAttribute('data-page') || '';
      if (pg === 'traffic') return 'traffic';
      var st = '';
      try { if (typeof screenType !== 'undefined' && screenType) st = String(screenType); } catch (e) {}
      if (st && st !== 'main') return st;
      if (lastType) return st || lastType;
      if (pg === 'gids') return 'gate';
      if (pg === 'bids') return 'baggage';
      return st || 'main';
    }
    function syncOps(kind) {
      var tfOk = kind === 'main' || kind === 'gate', ovOk = kind === 'gate';
      if (tfBtn) tfBtn.classList.toggle('mbar-off', !tfOk);
      if (ovBtn) ovBtn.classList.toggle('mbar-off', !ovOk);
      var ok = opsMay() && ((tfOk && tfBtn) || (ovOk && ovBtn));
      gOps.root.style.display = ok ? '' : 'none';
      if (!ok) gOps.root.classList.remove('open');
    }
    function syncScreen() {
      var kind = screenKind();
      ctrl.setAttribute('data-mbar-screen', kind);
      if (sw) sw.style.display = (kind === 'main') ? '' : 'none';
      if (subHead && subPaint) {
        var sel = document.getElementById('subScreenSel');
        var shown = (kind === 'gate' || kind === 'baggage') && !(sel && sel.style && sel.style.display === 'none');
        if (shown) {
          subPaint.key = (kind === 'baggage') ? 'appBelt' : 'gateWord';
          subPaint.en = (kind === 'baggage') ? 'Carousel' : 'Gate';
          paint(subPaint);
        }
        subHead.style.display = shown ? '' : 'none';
      }
      syncOps(kind);
    }
    window.addEventListener('fids-screen-type-change', function (e) {
      lastType = String((e && e.detail && e.detail.type) || '') || lastType;
      syncScreen();
    });
    window.addEventListener('fids-signed-in-change', syncScreen);
    gDisplay.root.querySelector('.mbar-title').addEventListener('click', syncScreen);
    syncScreen();

    // v24204 — SIGN IN, AT THE RIGHT END OF THE BAR. The bar a visitor brings
    // down from the top edge ends in Sign in, which opens the login dialog
    // (showLoginModal in fids-core.js; the worker checks the name and the
    // password). It is a visitor part of the bar (mbar-visitor) so menu.css
    // draws it signed out, and it is gone while signed in. The bar stays
    // folded at load, so a screen nobody touches (a wall screen, the
    // streams) never shows it.
    var signIn = document.createElement('button');
    signIn.type = 'button';
    signIn.id = 'mbarSignIn';
    signIn.className = 'mbar-title mbar-signin ' + VISITOR;
    storeLabel(signIn, 'barSignIn', 'Sign in');
    signIn.addEventListener('click', function (e) {
      e.stopPropagation();
      closeAll();
      if (typeof window.showLoginModal === 'function') window.showLoginModal();
    });
    ctrl.appendChild(signIn);
    // v24285 — SIGN OUT, AT THE RIGHT END OF THE BAR, while signed in.
    // menuLogout (menu.js) clears the session in both stores and reloads this
    // screen signed out.
    var signOut = document.createElement('button');
    signOut.type = 'button';
    signOut.id = 'mbarSignOut';
    signOut.className = 'mbar-title mbar-signout';
    signOut.textContent = 'Sign out';
    signOut.addEventListener('click', function (e) {
      e.stopPropagation();
      closeAll();
      if (typeof window.menuLogout === 'function') window.menuLogout();
    });
    ctrl.appendChild(signOut);

    document.addEventListener('click', function () { closeAll(); });

    // ── auto-hide ───────────────────────────────────────────────────────
    var hz = document.createElement('div'); hz.id = 'mbarHotzone';
    document.body.appendChild(hz);

    var hideTimer = null;
    function fold() {
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
      closeAll();
      document.body.classList.add('mbar-hidden');
    }
    function armHide() {
      // v24233 — the search box, the gate or belt heading, Board and
      // Operations for the screen type of the board as it is now (an added
      // flight turns the board to its gate without changeScreenType)
      syncScreen();
      // v24200 — signed out, a staff dropdown never stays open, and on a
      // screen of 700 px or less the bar stays folded with every dropdown
      // shut; on a wider one the visitor bar shows and folds like the staff bar
      if (!signedIn()) {
        closeStaff();
        if (!wide()) { fold(); return; }
      }
      document.body.classList.remove('mbar-hidden');
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(function () {
        // never hide while a dropdown or the airport panel is open
        var apOpen = (function () { var p = document.getElementById('apPanel'); return p && !p.classList.contains('hidden'); })();
        if (document.querySelector('.mbar-group.open') || apOpen) { armHide(); return; }
        document.body.classList.add('mbar-hidden');
      }, HIDE_AFTER_MS);
    }
    hz.addEventListener('mouseenter', armHide);
    hz.addEventListener('touchstart', armHide, { passive: true });
    // While the pointer is anywhere over the bar, it NEVER hides — the timer
    // only runs once the mouse has left. No more disappearing mid-use.
    ctrl.addEventListener('mouseenter', function () {
      if (!barAllowed()) { armHide(); return; }
      document.body.classList.remove('mbar-hidden');
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    });
    ctrl.addEventListener('mouseleave', armHide);
    ctrl.addEventListener('click', function () { if (barAllowed()) document.body.classList.remove('mbar-hidden'); });
    // v24200 — a session that starts shows the bar (folding again after the
    // usual 8 s); one that ends folds it and shuts every dropdown and the
    // airport panel. A visitor brings the visitor bar back with the hot zone.
    // v24227 (review) — a new role or new airports while signed in (the
    // check of the account, once a minute) leave the bar as it is: a screen
    // with the bar folded does not show it for 8 s.
    window.addEventListener('fids-signed-in-change', function (e) {
      if (signedIn()) { if (!(e && e.detail && e.detail.wasSignedIn)) armHide(); return; }
      var ap = document.getElementById('apPanel');
      if (ap) ap.classList.add('hidden');
      fold();
    });
    // a visitor finds the bar folded at load: a public screen never shows it
    // by itself
    if (signedIn()) armHide(); else fold();
    // v24200 (review) — the visitor words again when the languages change
    try { if (window.BoardStrings && typeof window.BoardStrings.onLangs === 'function') window.BoardStrings.onLangs(repaint); } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
