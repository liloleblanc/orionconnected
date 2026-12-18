/* ═══════════════════════════════════════════════════════════════════════
   gids-mobile-nav.js
   Mobile-only: (1) applies the gate day/night theme to the gate root,
   (2) injects the bottom Back/Search sheet. No-ops on desktop (>640px).
   Safe, additive — does not alter the gate renderer.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  function isMobile() { return window.matchMedia('(max-width: 640px)').matches; }

  /* The gate's own day and night, as the phone gate draws it
     (_gateDayNightTheme in fids-core.js: a pinned ?theme=, else the sun at
     the board's airport, else the hour).
     v24238 — the console's moon and sun (fids_console_theme) are the
     console's: this read them first, so the old staff menu held the phone
     gate of that browser light or dark at every hour, for visitors too. */
  function decideTheme() {
    try { if (typeof window._gateDayNightTheme === 'function') return window._gateDayNightTheme(); } catch (e) {}
    try {
      var dn = document.documentElement.getAttribute('data-daynight');
      if (dn === 'day' || dn === 'night') return dn === 'day' ? 'light' : 'dark';
    } catch (e) {}
    var h = new Date().getHours();
    return (h >= 6 && h < 19) ? 'light' : 'dark';
  }

  function applyTheme() {
    var wrap = document.querySelector('.g8-wrap');
    if (wrap) wrap.setAttribute('data-theme', decideTheme());
  }

  function injectNav() {
    if (!isMobile()) return;
    if (document.getElementById('gidsMobileNav')) return;     // already there
    var wrap = document.querySelector('.g8-wrap');
    if (!wrap) return;

    // v23970 — the phone's own language (one, fids_mobile_lang or the phone's),
    // from the store; these were English on every phone.
    var S = window.BoardStrings;
    var esc = S.esc;
    var _l = (typeof lang !== 'undefined' && lang) || 'en';
    var nav = document.createElement('div');
    nav.id = 'gidsMobileNav';
    nav.innerHTML =
      '<div class="gmn-options">' +
        '<button class="gmn-back" type="button">' +
          '<span style="font-size:24px;line-height:1;margin-top:-2px">\u2039</span> ' + esc(S.bs('back', _l)) + '</button>' +
        '<div class="gmn-search">' +
          '<input type="text" inputmode="text" placeholder="' + esc(typeof TL === 'function' ? TL('gateOrFlight') : '') + '">' +
          '<button class="gmn-go" type="button">' + esc(S.bs('go', _l)) + '</button>' +
        '</div>' +
      '</div>' +
      '<button class="gmn-tab" type="button">' +
        '<span class="gmn-grip"></span><span>' + esc(S.bs('menu', _l).toLocaleUpperCase(S.META[_l].intl)) + '</span></button>';
    wrap.appendChild(nav);

    // toggle open/close
    nav.querySelector('.gmn-tab').addEventListener('click', function () {
      nav.classList.toggle('open');
    });

    // Back -> picker (matches the existing nav convention)
    nav.querySelector('.gmn-back').addEventListener('click', function () {
      // Prefer the existing toolbar/menu if present; else go to picker.
      // v24200 — the toolbar is the staff menu: only for someone signed in
      // (fidsSignedIn in fids-core.js). A visitor goes to the picker.
      var staff = false;
      try { staff = typeof window.fidsSignedIn === 'function' && window.fidsSignedIn(); } catch (e) {}
      if (staff && typeof toggleToolbar === 'function') { try { toggleToolbar(); return; } catch (e) {} }
      window.location.href = 'picker.html';
    });

    // Search -> go to a gate / flight. Hook into existing lookup if available,
    // else fall back to picker with a query param the picker can read.
    function doSearch() {
      var q = (nav.querySelector('.gmn-search input').value || '').trim();
      if (!q) return;
      if (typeof window.gidsGoToQuery === 'function') { window.gidsGoToQuery(q); return; }
      window.location.href = 'picker.html?q=' + encodeURIComponent(q);
    }
    nav.querySelector('.gmn-go').addEventListener('click', doSearch);
    nav.querySelector('.gmn-search input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') doSearch();
    });
  }

  function boot() { applyTheme(); injectNav(); }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else { boot(); }

  // Re-apply if the gate re-renders (board rebuilds replace .g8-wrap).
  var mo = new MutationObserver(function () { applyTheme(); injectNav(); });
  try { mo.observe(document.body, { childList: true, subtree: true }); } catch (e) {}

  // Keep theme fresh across the day / on resize across the breakpoint.
  window.addEventListener('resize', function () { applyTheme(); injectNav(); });
})();
