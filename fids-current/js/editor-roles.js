/* ───────────────────────────────────────────────────────────────────────────
 * EDITOR ROLES — which Customize sections a signed-in role may use
 *
 * Shows/hides Customize-panel sections by role so regular staff can only
 * touch basic look settings, managers get more, and admins get everything.
 *
 * IMPORTANT: this is a UX GUARDRAIL, not hard security. Anything that
 * changes live data / saved settings is already enforced server-side by the
 * Cloudflare Worker (Auth role check). This layer just prevents accidental
 * changes from the on-screen menu.
 *
 * v24200 — SIGNED IN, OR NOTHING.
 * The role comes from the session token alone: fidsSignedInRole in
 * fids-core.js, the role named by a valid, unexpired token. The fids_user
 * copy in sessionStorage is not read (anyone can type a role into it). With
 * no token there is no role, and every section of the panel is hidden. The
 * per-screen lock (localStorage 'fids_editor_lock') that stood in for a role
 * when nobody was signed in, and defaulted to admin, is retired: setLock only
 * removes an old one. The role is checked again whenever the session changes
 * (fids-signed-in-change), each time the Customize tab opens (menu.js), and
 * every two seconds.
 *
 * Each Customize section is tagged in menu.html with data-sec="<cap>".
 * A section spans its tagged element through the sibling just before the
 * next data-sec element.
 * ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var RANK = { viewer: 1, operator: 2, admin: 3 };

  // Minimum role rank required to see each section capability.
  var CAP_MIN = {
    'look-basic':   RANK.viewer,    // where the theme is set, the night look (shown)
    'look-adv':     RANK.operator,  // where the font, the row size and the logo are set, the Display Studio link
    'blocks':       RANK.operator,  // GIDS gate blocks
    'display-opts': RANK.operator,  // display options, background
    'admin':        RANK.admin      // middle-screen media, reset-all
  };
  var LOCK_KEY = 'fids_editor_lock';

  // The signed-in role, or null: no token, an expired one, or no known role.
  function currentRole() {
    try {
      var r = (typeof window.fidsSignedInRole === 'function') ? window.fidsSignedInRole() : null;
      return (r && Object.prototype.hasOwnProperty.call(RANK, r)) ? r : null;
    } catch (e) { return null; }
  }

  // Retired (v24200): the lock no longer decides anything. Kept as a name so
  // a stale page calling it does no harm; it clears an old lock.
  function setLock() {
    try { localStorage.removeItem(LOCK_KEY); } catch (e) {}
    apply();
  }

  function apply() {
    try {
      var panel = document.getElementById('smTab_customize');
      if (!panel) return;
      var role = currentRole();
      var rank = role ? RANK[role] : -1;   // no role: no section is allowed

      var curCap = null;
      var kids = panel.children;
      for (var i = 0; i < kids.length; i++) {
        var el = kids[i];
        if (el.hasAttribute && el.hasAttribute('data-sec')) curCap = el.getAttribute('data-sec');
        var need = (curCap && CAP_MIN.hasOwnProperty(curCap)) ? CAP_MIN[curCap] : 0;
        var allowed = rank >= need;

        if (!allowed) {
          if (el.getAttribute('data-er-hidden') !== '1') {
            // Save the element's own inline display once so we can restore
            // it exactly (important for JS-toggled blocks like cuVisitorNote).
            el.setAttribute('data-er-disp', el.style.display || '');
            el.setAttribute('data-er-hidden', '1');
            el.style.display = 'none';
          }
        } else if (el.getAttribute('data-er-hidden') === '1') {
          // Only restore elements WE hid — never force-show anything else.
          el.style.display = el.getAttribute('data-er-disp') || '';
          el.removeAttribute('data-er-hidden');
          el.removeAttribute('data-er-disp');
        }
      }
    } catch (e) { /* fail-safe: leave the panel exactly as it was */ }
  }

  window.erSetLock = setLock;
  window.EditorRoles = { apply: apply, current: currentRole, setLock: setLock };

  // Apply once the menu fragment (loaded async by menu.js) is in the DOM,
  // then follow the session: on every change of it, and every two seconds.
  var tries = 0;
  var iv = setInterval(function () {
    if (document.getElementById('smTab_customize')) { apply(); clearInterval(iv); }
    else if (++tries > 80) clearInterval(iv);
  }, 75);
  try { window.addEventListener('fids-signed-in-change', apply); } catch (e) {}
  setInterval(apply, 2000);
})();
