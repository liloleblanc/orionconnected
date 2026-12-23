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

  var KNOWN = ['aircraft', 'media', 'map'];

  // v24285 — the blocks a browser kept for the old menu (fids_gids_blocks)
  // are not read any more: the line of the TV in the Screens list decides,
  // else the design it plays, else the usual three in their usual order.

  function defaults() {
    return { order: KNOWN.slice(), enabled: { aircraft: true, media: true, map: true } };
  }

  // v24231 — a TV paired through the Screens list may have its own blocks on
  // its line there (fidsScreenChoices in host-airport.js). They decide which
  // blocks show on that TV. Null when the TV has none.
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
  // Null when it has none; the order is then the one of the design, else the
  // usual one.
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
  // Studio design this TV plays, under the TV's own line. Null when it has
  // none.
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
    var cfg = design() || defaults();
    var e = own();
    if (e) cfg = { order: ownOrder() || cfg.order.slice(), enabled: e };
    return cfg;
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
    assemble: assemble
  };
})();
