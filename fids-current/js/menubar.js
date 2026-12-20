/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 MENU BAR — the top control bar becomes a titled menu
   bar (Menu / Display / Operations / Options + search) that AUTO-HIDES:
   slides away after 8s idle so it can never block the banner; a thin
   hot-zone at the top edge (or any touch at the top) brings it back.
   Existing controls are re-parented into the dropdowns, so every control
   keeps its original id and handler — no behavior is duplicated here.

   v24200 — FOR SIGNED-IN STAFF; A VISITOR MOVES AROUND AND LOOKS. With
   nobody signed in (fidsSignedIn in fids-core.js: a valid, unexpired session
   token) a visitor gets four things of the bar and nothing else: the screen
   type and the gate or belt (Display), the search box in the bar (on the
   departures and arrivals board: v24233), Find a Flight (Search) and the
   Show only filters with Clear Filters (Board). What
   a visitor may use carries the class mbar-visitor (marked here for the bar,
   in menu.html for the two sections), and menu.css draws nothing else of the
   bar, its dropdowns or those sections on a page without html.fids-signed-in.
   For a visitor the hot zone and a touch at the top bring the bar on a screen
   over 700 px wide (its sections are built at any width) and it folds as it does for
   staff; it stays folded at load, and at 700 px and under a visitor gets no
   bar at all. Only the visitor dropdowns open for a visitor; a staff dropdown
   never does, and the end of a session shuts every dropdown and folds the
   bar. A session that starts while the page is up (fids-signed-in-change)
   shows the staff bar. Sign in with the Sign in button at the right end of
   the bar (v24204), or with login in the address of the board (see README).
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function () {
  'use strict';

  var HIDE_AFTER_MS = 8000;
  // v24200 — the one class of what a visitor may use, and the width over which
  // the full sections are built and a visitor gets the bar (menu.css: 700 px)
  var VISITOR = 'mbar-visitor';
  var WIDE_PX = 700;
  // v24226 — the settings page, linked first in the bar for staff
  var SETTINGS_PAGE = 'https://settings.orionconnected.com/';
  // v24266 — a link to the settings page opens it on the airport of this board,
  // not on the last airport used there. Its ?ap= is written when the link is
  // pressed (by mouse, finger or key), so a board that changed airport since
  // the menu loaded opens the right one, and every link has it: those of the
  // bar here and those of the console in menu.html.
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
      // the legacy ⚙ openers are gone for good — the top hot-zone is
      // the one way to reveal the bar. v24236 — and gone from menu.html
      // too (#menuTrigger, #menuBadge), so there is nothing left to hide.
      // light-board adaptation — on light themes the bar itself goes light
      + 'body.fids-light-board .ctrl{background:rgba(233,238,243,0.97) !important;box-shadow:0 2px 12px rgba(13,36,64,0.18) !important;}'
      + 'body.fids-light-board .mbar-title{color:#16283C;}'
      + 'body.fids-light-board .mbar-title:hover{background:rgba(13,36,64,.08);}'
      + 'body.fids-light-board .mbar-group.open .mbar-title{background:rgba(13,36,64,.12);color:#0d2440;}'
      + 'body.fids-light-board .mbar-panel{background:#ffffff;border-color:#C7D2DD;box-shadow:0 12px 30px rgba(13,36,64,.25);}'
      + 'body.fids-light-board .mbar-link{color:#31435a;}'
      + 'body.fids-light-board .mbar-link:hover{background:rgba(13,36,64,.07);color:#0d2440;}'
      + 'body.fids-light-board .mbar-sec{color:#6b7c92;}'
      // v23215 — THE RE-PARENTED CONSOLE CONTENT GOES DARK-INK ON LIGHT
      // BOARDS (the fault: text invisible against a same-coloured
      // background, across much of it). The wide panels host the old
      // sidebar's sections, whose text was styled WHITE for the dark
      // sidebar; on a light board the panel is white — measured on mist:
      // 'Teal', 'Mist (light)', 'Use airport default' all rgb(255,255,255)
      // on rgb(255,255,255). Every text node and form control in a light
      // panel takes readable navy ink.
      + 'body.fids-light-board .mbar-panel .sm-tab-content,'
      + 'body.fids-light-board .mbar-panel .sm-tab-content *{color:#16283C !important;}'
      + 'body.fids-light-board .mbar-panel select,'
      + 'body.fids-light-board .mbar-panel option,'
      + 'body.fids-light-board .mbar-panel input,'
      + 'body.fids-light-board .mbar-panel textarea{color:#16283C !important;background:#ffffff !important;border-color:#C7D2DD !important;}'
      // v24260 — the boxes of Stock pictures that stay dark on a light board
      // (the library list, the stock found, the move box, the three filters,
      // the line after Add) have white ink: the navy above was navy on navy
      // there, about 1:1. Apply is amber and keeps the navy.
      + 'body.fids-light-board .mbar-panel #mlLibraryList *,'
      + 'body.fids-light-board .mbar-panel #mlVzResults *,'
      + 'body.fids-light-board .mbar-panel #mlLibFlash,'
      + 'body.fids-light-board .mbar-panel #mlBulkPanel *:not(select):not(option):not(.sm-btn),'
      + 'body.fids-light-board .mbar-panel #mlFilterAll,'
      + 'body.fids-light-board .mbar-panel #mlFilterVideo,'
      + 'body.fids-light-board .mbar-panel #mlFilterImage{color:#ffffff !important;}'
      + 'body.fids-light-board .mbar-panel .sm-sec-title,'
      + 'body.fids-light-board .mbar-panel .mbar-sec{color:#6b7c92 !important;}'
      // v24250 — no .mbar-theme rule: the Quick theme and Font lists it drew are gone
      // Full sections re-parented from the retired console — wide scrollable panels
      + '.mbar-panel.mbar-wide{width:470px;max-width:min(94vw,540px);max-height:74vh;overflow-y:auto;overscroll-behavior:contain;}'
      + '.mbar-panel.mbar-wide .sm-tab-content{display:block !important;position:static !important;max-height:none !important;overflow:visible !important;padding:0 !important;}'
      + '@media (min-width:701px){#overlayMenu{display:none !important;}}'
      // Slim bar — the board
      // should own the screen; the admin bar is a visitor.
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
      + '.mbar-panel .btn{width:100%;text-align:left;}'
      + '.mbar-panel .mbar-sec{font-size:10px;letter-spacing:1.2px;color:#8b96a5;font-weight:800;'
      +   'text-transform:uppercase;margin:3px 0 -3px;}'
      + '.mbar-link{background:transparent;border:none;color:#cdd6e4;text-align:left;font-size:13px;'
      +   'font-weight:600;padding:7px 9px;border-radius:7px;cursor:pointer;font-family:inherit;}'
      + '.mbar-link:hover{background:rgba(255,255,255,.09);color:#fff;}'
      + '.mbar-info-wrap{display:flex;align-items:center;gap:10px;margin-left:auto;}'
      // v24250 — a plain line in a dropdown saying where a control went
      + '.mbar-moved{font-size:12px;line-height:1.4;color:#9ca3af;padding:2px 9px;}'
      + 'body.fids-light-board .mbar-moved{color:#5b6b80;}'
      + '.mbar-moved a{color:#f0b429;}'
      + 'body.fids-light-board .mbar-moved a{color:#16283C;}'
      // v24277 — under the videos choice: what became of it, and the link
      + '.mbar-videos-said,.mbar-videos-more{font-size:12px;line-height:1.4;color:#cdd6e4;padding:0 9px;margin-top:-4px;max-width:250px;}'
      + '.mbar-videos-more{color:#f0b429;}'
      + 'body.fids-light-board .mbar-videos-said,body.fids-light-board .mbar-videos-more{color:#16283C;}'
      // v24204 — Sign in: at the right end, outlined, and only while signed out
      + '.ctrl .mbar-signin{margin-left:auto;border:1px solid rgba(255,255,255,.35);}'
      + 'body.fids-light-board .ctrl .mbar-signin{border-color:rgba(13,36,64,.35);}'
      + 'html.fids-signed-in .ctrl .mbar-signin{display:none !important;}'
      // v24226 — the Settings page link: a plain link that looks like a title
      // of the bar (it is not one: the code that walks .mbar-title, and its
      // language, are for the dropdowns)
      + '.ctrl a.mbar-settings-page{display:inline-flex;align-items:center;text-decoration:none;color:#e6e9ee;'
      +   'font-weight:700;font-size:13px;letter-spacing:.6px;padding:4px 11px;border-radius:7px;font-family:inherit;white-space:nowrap;}'
      + '.ctrl a.mbar-settings-page:hover{background:rgba(255,255,255,.1);color:#fff;}'
      + '.ctrl a.mbar-settings-page .car{opacity:.55;font-size:10px;margin-left:5px;}'
      + 'body.fids-light-board .ctrl a.mbar-settings-page{color:#16283C;}'
      + 'body.fids-light-board .ctrl a.mbar-settings-page:hover{background:rgba(13,36,64,.08);}'
      + 'html:not(.fids-signed-in) .ctrl .mbar-settings-page{display:none !important;}';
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
        // them. The sidebar syncs on openOverlayMenu(); this bar hosts the
        // same controls and never did, so whatever they were seeded with at
        // fragment-load time is what was displayed — a GIDS screen reporting FIDS.
        // Cheap, and it means the panel cannot show a stale value no matter
        // which code path last changed it.
        if (!was && typeof window._syncMenu === 'function') {
          try { window._syncMenu(); } catch (err) {}
        }
        if (!was) keepOnScreen(p);
        armHide();
      });
      g.appendChild(b); g.appendChild(p);
      return { root: g, panel: p };
    }
    // v24260 — A DROPDOWN STAYS ON THE SCREEN. It opens from the left edge of
    // its title, and the titles of an Admin now reach far enough right that
    // Stock pictures and Options ran off a screen 1280 wide. One that would
    // pass the right edge moves left by just what is missing, and never past
    // the left edge.
    function keepOnScreen(p) {
      try {
        p.style.left = '0px';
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
      // NB: never touch el.style.display — several controls (override,
      // background group) are admin/context-gated by their inline display.
      return el;
    }
    function link(panel, label, fn) {
      var b = document.createElement('button'); b.className = 'mbar-link'; b.textContent = label;
      b.addEventListener('click', function () { closeAll(); try { fn(); } catch (e) {} });
      panel.appendChild(b);
      return b;
    }
    // v24250 — one plain staff line in a dropdown: where a control went
    // v24260 — with a link to the settings page in it (Look) where it went there
    function note(panel, text, after) {
      var n = document.createElement('div'); n.className = 'mbar-moved'; n.textContent = text;
      var a = document.createElement('a');
      a.href = SETTINGS_PAGE + '#look'; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.textContent = 'settings page';
      n.appendChild(a);
      var rest = document.createElement('span'); rest.textContent = after;
      n.appendChild(rest);
      panel.appendChild(n);
      return n;
    }

    // v24277 — HOW OFTEN A VIDEO PLAYS AT THE GATES of the airport of this
    // board: the choice of the card of that name on the settings page (Media),
    // with the same words, saved in the airport record (menuSaveVideoEvery,
    // menu.js) and read by its gate screens within seconds. For the people who
    // may change this airport (_menuMayPublish: an Admin, or a Manager of it);
    // nobody else sees it.
    function videosChoice(g) {
      var add = function (tag, cls, text) {
        var n = document.createElement(tag); n.className = cls; n.textContent = text;
        g.panel.appendChild(n);
        return n;
      };
      var head = add('label', 'mbar-sec', 'Videos at the gates');
      var sel = add('select', 'mbar-videos', '');
      sel.id = 'mbarVideos';
      head.setAttribute('for', 'mbarVideos');
      [['always', 'Every round'], ['10', 'One every 10 minutes'], ['', 'One every 15 minutes (usual)'], ['30', 'One every 30 minutes'], ['60', 'One an hour'], ['off', 'No videos']].forEach(function (o) {
        var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1];
        sel.appendChild(op);
      });
      var said = add('div', 'mbar-videos-said', '');
      said.id = 'mbarVideosSaid';
      said.setAttribute('role', 'status');
      var more = add('a', 'mbar-videos-more', 'Choose the videos');
      more.href = SETTINGS_PAGE + '#media'; more.target = '_blank'; more.rel = 'noopener noreferrer';
      var saving = false, at = '';
      function code() { return typeof _acCurrentCode === 'function' ? _acCurrentCode() : ''; }
      function say(text) { said.textContent = text; said.style.display = text ? '' : 'none'; }
      function sync() {
        var ap = code(), may = typeof _menuMayPublish === 'function' && _menuMayPublish(ap);
        [head, sel, more].forEach(function (n) { n.style.display = may ? '' : 'none'; });
        if (ap !== at || !may) { at = ap; say(''); }
        if (!may || saving) return;
        var now = menuVideoEvery(ap);
        // its record is still being read: nothing to choose from yet
        sel.disabled = now === null;
        sel.value = now || '';
      }
      sel.addEventListener('change', function () {
        var ap = code();
        saving = sel.disabled = true;
        say('Saving...');
        menuSaveVideoEvery(ap, sel.value).then(function (why) {
          saving = false;
          sync();
          if (code() === ap) say(why ? 'Not saved: ' + why : 'Saved');
        });
      });
      g.root.querySelector('.mbar-title').addEventListener('click', function () {
        say(''); sync();
        // a board that has not read its airport yet
        if (sel.disabled && typeof loadAirportConfig === 'function') loadAirportConfig(code()).then(sync, function () {});
      });
      ['fids-signed-in-change', 'fids-airport-config-ready'].forEach(function (t) { window.addEventListener(t, sync); });
      say(''); sync();
    }

    // ── build the bar ───────────────────────────────────────────────────
    var stw = ctrl.querySelector('.screen-type-wrap');

    // v24200 — Display is a visitor dropdown: the screen type and the gate or
    // belt are for visitors, the rest of it (the Airport button) is not.
    // v24250 — Background (the three squares and the gear) and Font are gone
    // from it: Customize has the first, the settings page the second, for the
    // people who may change them.
    var gDisplay = group('Display', true, 'barDisplay');
    move('screenTypeSel', gDisplay.panel, 'Screen type', true, 'barScreenType');
    // v24233 — THE GATE OR BELT BOX HAS A HEADING: Gate over the gates of a
    // gate screen, Belt over the belts of the baggage hall, store words in the
    // lead language of the board (gateWord, appBelt), shown with the box
    // (syncScreen below). A visitor saw a bare GATE 3 with nothing saying it
    // could be changed.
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
    videosChoice(gDisplay);
    // v24250 — the copies of Customize that sat here (the Background squares
    // with their gear, moved out of the bar of the board, and a second Font
    // list) are gone. A User could change the font here although Customize
    // keeps it for Managers and Admins. One plain line says where they are.
    // v24260 — the font is set on the settings page alone now.
    note(gDisplay.panel, 'Font: the ', ' (Look). Background: Customize (Managers and Admins).');

    var gOps = group('Operations');
    move('testFlightBtn', gOps.panel);
    move('overrideBtn', gOps.panel);
    link(gOps.panel, 'Refresh live data', function () { if (typeof window.fetchLive === 'function') window.fetchLive(); });
    // v24200 — Operations changes what visitors see (gate overrides, added
    // flights), so it is for editors only: admin or operator (fidsCanEdit in
    // fids-core.js). A viewer account is read-only and does not get it.
    function syncOps() {
      var ok = false;
      try { ok = typeof window.fidsCanEdit === 'function' && window.fidsCanEdit() === true; } catch (e) {}
      gOps.root.style.display = ok ? '' : 'none';
      if (!ok) gOps.root.classList.remove('open');
    }
    syncOps();
    window.addEventListener('fids-signed-in-change', syncOps);

    var gOptions = group('Options');
    // v24250 — Quick theme and Custom colours are gone: both were copies, and
    // an Admin changed every screen of the airport with one click here. One
    // plain line says where the theme is (v24260: on the settings page alone).
    // On a screen of 700 px or less Customize is not in the bar (a staff
    // section is built on a wide screen only), so there this link is the way
    // to it: it opens the console on Customize. Where Customize is in the bar
    // the link is hidden (buildSections below).
    note(gOptions.panel, 'Theme: the ', ' (Look).');
    var custLink = link(gOptions.panel, 'Customize', function () {
      var titles = document.querySelectorAll('.mbar-title');
      for (var i = 0; i < titles.length; i++) {
        if (titles[i].textContent.replace('▾', '').trim() === 'Customize') { titles[i].click(); return; }
      }
      // mobile / section not built — the overlay console, opened on Customize
      // (its Board and Search parts live in the bar)
      if (typeof window.openOverlayMenu === 'function') {
        window.openOverlayMenu();
        if (typeof window.smSwitchTab === 'function') { try { window.smSwitchTab('customize'); } catch (e) {} }
      }
    });
    custLink.id = 'mbarCustomize';
    // v24200 — signing out, from the bar (the console footer that held Logout
    // is not shown on a desktop). menuLogout (menu.js) clears the session in
    // both stores and reloads this screen signed out.
    link(gOptions.panel, 'Sign out', function () {
      if (typeof window.menuLogout === 'function') window.menuLogout();
    });
    // ── FULL MENUS: the console's sections live IN the bar now — the
    // console overlay itself is retired on desktop. The fragment loads async,
    // so poll for it, then re-parent each tab's content into its own wide
    // dropdown. Admin-gated sections appear/disappear with their console
    // tab-button visibility (checked on every open + a slow poll).
    // v24200 — a section whose content carries mbar-visitor in menu.html
    // (Board, Search) is a visitor dropdown; menu.css shows a visitor only the
    // parts of it marked the same way.
    // v24200 (review) — and it is built at any width: a window opened at 700
    // px or under and made wider then has the whole visitor bar (menu.css
    // draws none of the bar for a visitor at 700 px and under). A staff
    // section, which takes its part out of the console, is built on a wide
    // screen, at load or when the window becomes wide.
    (function () {
      // v24250 — the Users dropdown is gone: People on the settings page has
      // it, for Admins, as it was. In its place, a plain link to People,
      // shown to Admins with the other admin sections (the rail link
      // smUsersMoved in menu.html says when).
      // v24260 — so is the Media dropdown: the library and the ads of each
      // airline are Media on the settings page (the rail link smMediaMoved),
      // and Stock pictures holds the two jobs the settings page does not have
      // (the Vecteezy stock search, and sorting the library).
      var SECTIONS = [
        { title: 'Board',     tab: 'smTab_display', key: 'barBoard' },
        { title: 'Search',    tab: 'smTab_search',  key: 'barSearch' },
        { title: 'Customize', tab: 'smTab_customize' },
        { title: 'Airport',   tab: 'smTab_airport', gateBtn: 'smTabAirport' },
        { title: 'Media',     tab: 'mbarMediaMoved', gateBtn: 'smMediaMoved', href: SETTINGS_PAGE + '#media' },
        { title: 'Stock pictures', tab: 'smTab_media', gateBtn: 'smTabMedia' },
        { title: 'Users',     tab: 'mbarUsersMoved', gateBtn: 'smUsersMoved', href: SETTINGS_PAGE + '#people' }
      ];
      var made = {};
      // A staff link of the bar to the settings page, shaped like the
      // Settings page link (not a dropdown title: the code that walks
      // .mbar-title is for the dropdowns)
      function movedLink(s) {
        var a = document.createElement('a');
        a.id = s.tab;
        a.className = 'mbar-settings-page';
        a.href = s.href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.title = 'Moved to the settings page. Opens in a new tab';
        a.textContent = s.title;
        var arrow = document.createElement('span');
        arrow.className = 'car';
        arrow.textContent = '↗';
        a.appendChild(arrow);
        a.addEventListener('click', function () { closeAll(); });
        return { root: a };
      }
      function buildSections() {
        SECTIONS.forEach(function (s) {
          if (made[s.tab]) return;
          if (s.href) {
            if (!wide()) return;
            made[s.tab] = movedLink(s);
            made[s.tab].root.style.display = 'none'; // until the gate says visible
            ctrl.insertBefore(made[s.tab].root, gOptions.root);
            return;
          }
          var content = document.getElementById(s.tab);
          if (!content) return;
          var forVisitors = content.classList.contains(VISITOR);
          if (!forVisitors && !wide()) return;
          var g = group(s.title, forVisitors, forVisitors ? s.key : '');
          g.panel.classList.add('mbar-wide');
          g.panel.appendChild(content);
          ctrl.insertBefore(g.root, gOptions.root);
          made[s.tab] = g;
          // v24236 — the console has no tab for a section a visitor meets in
          // the bar (Board, Search): menu.html has no Display or Search tab.
          if (s.gateBtn) g.root.style.display = 'none'; // until the gate says visible
          // The console modules LOAD their data on tab ACTIVATION
          // (smSwitchTab) — which the bar never fired, so Media opened to
          // an empty shell
          // Fire the activation whenever the dropdown opens.
          (function (tabKey, groupEl) {
            groupEl.root.querySelector('.mbar-title').addEventListener('click', function () {
              if (groupEl.root.classList.contains('open') && typeof window.smSwitchTab === 'function') {
                try { window.smSwitchTab(tabKey); } catch (e) {}
              }
            });
          })(s.tab.replace('smTab_', ''), g);
        });
        // v24250 — Customize is in the bar: the Options link to it is not needed
        if (made['smTab_customize']) custLink.style.display = 'none';
        // neuter the retired console opener so nothing can pop the empty shell
        if (made['smTab_customize'] && typeof window.openOverlayMenu === 'function' && !window.openOverlayMenu._mbarNoop) {
          var noop = function () {};
          noop._mbarNoop = true;
          window.openOverlayMenu = noop;
        }
      }
      function syncAdminVisibility() {
        SECTIONS.forEach(function (s) {
          if (!s.gateBtn || !made[s.tab]) return;
          var btn = document.getElementById(s.gateBtn);
          var vis = btn && getComputedStyle(btn).display !== 'none';
          made[s.tab].root.style.display = vis ? '' : 'none';
        });
      }
      var tries = 0;
      var poll = setInterval(function () {
        buildSections();
        syncAdminVisibility();
        if (++tries > 40 && (made['smTab_customize'] || !wide())) clearInterval(poll);
      }, 500);
      setInterval(syncAdminVisibility, 3000);
      // v24200 — and at once when the session changes (after menu.js has
      // shown or hidden the admin tab buttons this reads)
      window.addEventListener('fids-signed-in-change', function () { setTimeout(syncAdminVisibility, 0); });
      // v24200 (review) — a window made wide gets the staff sections then
      window.addEventListener('resize', function () {
        if (!wide()) return;
        buildSections();
        syncAdminVisibility();
      });
    })();

    // insert groups right after the Menu button
    ctrl.insertBefore(gDisplay.root, ctrl.firstChild);
    ctrl.insertBefore(gOps.root, gDisplay.root.nextSibling);
    ctrl.insertBefore(gOptions.root, gOps.root.nextSibling);

    // v24226 — THE SETTINGS PAGE, FIRST IN THE BAR, FOR STAFF ONLY.
    // While settings move from this menu to the settings page, staff reach
    // the page from here in one click: a plain link, in a new tab. It is a
    // staff part of the bar (no mbar-visitor), so menu.css draws none of it
    // signed out, and the rule above says the same on its own.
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
    // fids-core.js) and sat there doing nothing on a gate screen, the baggage
    // hall and the air traffic screen: it is not shown there now. Find a
    // Flight (the Search dropdown, menu.js) finds a flight on every screen,
    // from the flights already loaded, and opens its gate or belt.
    // The screen type is the one of the board (screenType in fids-core.js),
    // heard when it changes (fids-screen-type-change, changeScreenType) and
    // read again whenever the bar is brought down. Before the first change a
    // gate page or a baggage page is what its name says (body data-page): the
    // gate and belt pages turn to their type once the flights are in.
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
    function syncScreen() {
      var kind = screenKind();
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
    }
    window.addEventListener('fids-screen-type-change', function (e) {
      lastType = String((e && e.detail && e.detail.type) || '') || lastType;
      syncScreen();
    });
    gDisplay.root.querySelector('.mbar-title').addEventListener('click', syncScreen);
    syncScreen();

    // v24204 — SIGN IN, AT THE RIGHT END OF THE BAR. Signed out there was no
    // way in that could be seen: staff had to know to put login in the
    // address or type it on the board. The bar a visitor brings down from the
    // top edge now ends in Sign in, which opens the same login dialog
    // (showLoginModal in fids-core.js; the dialog still asks for a name and a
    // password, and the worker checks them). It is a visitor part of the bar
    // (mbar-visitor) so menu.css draws it signed out, and it is gone while
    // signed in, where Options holds Sign out. The bar stays folded at load,
    // so a screen nobody touches (a wall screen, the streams) never shows it.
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

    // v24223 — a window the console opens over the page (Pick from Library,
    // the ad framing window) is on the page body, outside the dropdown, so its
    // clicks reached this closer and shut the dropdown it was opened from.
    // Clicks inside such a window (marked data-mbar-keep) leave the dropdowns
    // as they are.
    function inKeptWindow(t) {
      return !!(t && t.closest && t.closest('[data-mbar-keep]'));
    }
    function keptWindowOpen() {
      var all = document.querySelectorAll('[data-mbar-keep]');
      for (var i = 0; i < all.length; i++) {
        var w = all[i];
        if (w.isConnected && getComputedStyle(w).display !== 'none' && w.getClientRects().length) return true;
      }
      return false;
    }
    document.addEventListener('click', function (e) { if (inKeptWindow(e && e.target)) return; closeAll(); });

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
      // v24233 — the search box and the gate or belt heading for the screen
      // type of the board as it is now (an added flight turns the board to its
      // gate without changeScreenType)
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
        // never hide while a dropdown, the airport panel, or the sidebar is open
        var apOpen = (function () { var p = document.getElementById('apPanel'); return p && !p.classList.contains('hidden'); })();
        var smOpen = (function () { var m = document.getElementById('overlayMenu'); return m && m.offsetWidth > 0 && getComputedStyle(m).display !== 'none' && m.classList.contains('open'); })();
        if (document.querySelector('.mbar-group.open') || apOpen || smOpen || keptWindowOpen()) { armHide(); return; }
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
