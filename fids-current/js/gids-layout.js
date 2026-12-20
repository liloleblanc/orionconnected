/* ───────────────────────────────────────────────────────────────────────────
 * GIDS LAYOUT BLOCKS — customization layer for the gate screen
 *
 * This is the "decoration" layer over the stable core. It controls which of
 * the GIDS columns render and in what order, WITHOUT editing the rendering
 * engine in fids-core.js. It is intentionally tiny, self-contained, and
 * fails safe: any error or missing/invalid config falls back to the exact
 * default behaviour (aircraft | media | map), so this file can never blank
 * the board.
 *
 * Blocks (the three columns assembled by buildV2GateLayout):
 *   - aircraft : left  — livery, flight, equipment, inbound panel
 *   - media    : center — rotating ad / video carousel
 *   - map      : right  — route map + destination weather
 *
 * The bottom message strip is NOT a toggleable block: it already self-hides
 * when empty and is used for safety-critical gate-change / override messages.
 * ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var STORAGE_KEY = 'fids_gids_blocks';
  var KNOWN = ['aircraft', 'media', 'map'];

  // v24200 — the layout is kept in this browser. Changing it is for a
  // signed-in editor, admin or operator (fidsCanEdit in fids-core.js; a viewer
  // is read-only), and a signed-out screen follows it only when an editor
  // saved it (fidsDeviceValue): one a visitor set before v24200 no longer
  // rearranges the gate. Without fids-core.js, the default.
  function canEdit() {
    try { return typeof window.fidsCanEdit === 'function' && window.fidsCanEdit() === true; } catch (e) { return false; }
  }
  function stored() {
    try { return (typeof window.fidsDeviceValue === 'function') ? window.fidsDeviceValue(STORAGE_KEY) : null; } catch (e) { return null; }
  }

  function defaults() {
    return { order: KNOWN.slice(), enabled: { aircraft: true, media: true, map: true } };
  }

  // v24231 — a TV paired through the Screens list may have its own blocks on
  // its line there (fidsScreenChoices in host-airport.js). They decide which
  // blocks show on that TV, over what this browser keeps. Null when the TV
  // has none.
  function own() {
    try {
      var b = window.fidsScreenChoices && window.fidsScreenChoices.blocks();
      if (!b) return null;
      var e = {}, on = 0;
      KNOWN.forEach(function (k) { e[k] = b[k] !== false; if (e[k]) on++; });
      return on ? e : null;
    } catch (e2) { return null; }
  }
  // v24246 — and their order, left to right, when its line has one (the
  // usual order too, when staff put it there): the three blocks, each once.
  // Null when it has none; the order is then the one this browser keeps, as
  // before (the usual one unless staff moved a block in the menu on that TV).
  function ownOrder() {
    try {
      var b = window.fidsScreenChoices && window.fidsScreenChoices.blocks();
      if (!b || !own() || !Array.isArray(b.order)) return null;
      var o = [];
      b.order.forEach(function (k) { if (KNOWN.indexOf(k) !== -1 && o.indexOf(k) === -1) o.push(k); });
      KNOWN.forEach(function (k) { if (o.indexOf(k) === -1) o.push(k); });
      return o;
    } catch (e) { return null; }
  }

  // BOARD DESIGN HOOK (js/board-design.js): the boxes and the order of the
  // Studio design this TV plays, over what this browser keeps and under the
  // TV's own line. Null when it has none.
  function design() {
    try {
      var b = window.boardDesign && window.boardDesign.blocks();
      if (!b) return null;
      var e = {}, o = [], on = 0;
      KNOWN.forEach(function (k) { e[k] = b[k] !== false; if (e[k]) on++; });
      (b.order || []).forEach(function (k) { if (KNOWN.indexOf(k) !== -1 && o.indexOf(k) === -1) o.push(k); });
      KNOWN.forEach(function (k) { if (o.indexOf(k) === -1) o.push(k); });
      return on ? { order: o, enabled: e } : null;
    } catch (e2) { return null; }
  }

  // Returns a sanitized config: the TV's own blocks, and their order, when
  // it has them.
  function get() {
    var cfg = design() || kept();
    var e = own();
    if (e) cfg = { order: ownOrder() || cfg.order.slice(), enabled: e };
    return cfg;
  }

  // Returns a sanitized config. ANY problem → defaults (fail-safe).
  function kept() {
    try {
      var raw = stored();
      if (!raw) return defaults();
      var p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return defaults();

      var def = defaults();
      var enabled = {};
      KNOWN.forEach(function (k) {
        enabled[k] = (p.enabled && typeof p.enabled[k] === 'boolean') ? p.enabled[k] : true;
      });

      // Keep only known block names, preserve order, append any missing.
      var order = [];
      if (Array.isArray(p.order)) {
        p.order.forEach(function (k) {
          if (KNOWN.indexOf(k) !== -1 && order.indexOf(k) === -1) order.push(k);
        });
      }
      KNOWN.forEach(function (k) { if (order.indexOf(k) === -1) order.push(k); });

      // Never allow a completely empty board — if nothing is enabled,
      // ignore the config and use defaults.
      var anyOn = order.some(function (k) { return enabled[k]; });
      if (!anyOn) return def;

      return { order: order, enabled: enabled };
    } catch (e) {
      return defaults();
    }
  }

  function set(cfg) {
    if (!canEdit()) return;
    try {
      var clean = kept(); // start from a sane base (this browser, not the TV list)
      if (cfg && Array.isArray(cfg.order)) clean.order = cfg.order;
      if (cfg && cfg.enabled) clean.enabled = cfg.enabled;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ order: clean.order, enabled: clean.enabled }));
      window.fidsDeviceMark(STORAGE_KEY);
    } catch (e) { /* storage may be unavailable — non-fatal */ }
  }

  function reset() {
    if (!canEdit()) return;
    try { localStorage.removeItem(STORAGE_KEY); window.fidsDeviceUnmark(STORAGE_KEY); } catch (e) {}
  }

  // Given a map of { blockName: htmlString }, return the column HTML joined
  // in the configured order, skipping disabled blocks. Defensive: on ANY
  // error, return the three columns in default order.
  function assemble(parts) {
    try {
      var cfg = get();
      var out = '';
      cfg.order.forEach(function (name) {
        if (cfg.enabled[name] && typeof parts[name] === 'string') out += parts[name];
      });
      if (out) return out;
    } catch (e) {}
    return (parts.aircraft || '') + (parts.media || '') + (parts.map || '');
  }

  window.GIDSBlocks = {
    KNOWN: KNOWN.slice(),
    defaults: defaults,
    get: get,
    /** True when the Screens list decides the blocks of this TV (v24231). */
    fromScreen: function () { return !!own(); },
    /** True when it decides their order too (v24246). */
    orderFromScreen: function () { return !!ownOrder(); },
    set: set,
    reset: reset,
    assemble: assemble
  };
})();
